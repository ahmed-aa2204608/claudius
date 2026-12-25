// Websites. Normally in a separate Claudius browser with its own profile, where
// the person's own tabs and sign-ins are out of reach. With own set, in a window
// of the person's own Chrome instead (see chrome.mjs), under stricter rules.
import { EventEmitter } from 'node:events'
import { blockedSite, mayPay, mustPress, needsYesOnWeb, needsYesToOpen, plainKeys, presses, privateField, risky, sameLink, siteOf, still } from './guard.mjs'
import { BITS, BOTH, BUSY, CALENDAR, CHOSEN, CLICKS, DRAWING, DRAWN, HUNT, LETGO, LONG, MORE, OFFERS, PICK, PUSH, PUT, SCROLLER, STANDS, TAKEN, WRITES, WRITTEN, bits, dated, dayOf, number, pointed, tame, way } from './gestures.mjs'
import { onward } from './hands.mjs'
import { Places } from './os/places.mjs'
import { ABOUT_COOKIES, CLOSE, DECLINE, OVERLAY, OVERLAYS, SKIP, SKIP_AD, best, closer } from './overlay.mjs'
import { PRESS, aim, check, clip, labelOf, report, target } from './pick.mjs'
import { PROGRAM, READ, Shelf, changes, png, shifted, squares } from './play.mjs'
import { runProgram } from './program.mjs'
import { REFUSED, robotFrame, robotName } from './robot.mjs'
import { ABOUT, ADVERT, ADVERT_ON, AFTER, FRAME, FileShow, MUTED, PLAYERS, VIDEO_FILE, WORDS, clock, moment, sample, side, spoken, spread } from './watch.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
const USE = new Set(['link', 'button', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'slider', 'spinbutton', 'option', 'treeitem', 'listbox', 'date', 'datetime', 'inputtime', 'colorwell'])
const STATES = ['checked', 'selected', 'expanded', 'pressed']
const KEYS = { return: ['Enter', 13, '\r'], enter: ['Enter', 13, '\r'], tab: ['Tab', 9], escape: ['Escape', 27], esc: ['Escape', 27], space: [' ', 32, ' '], backspace: ['Backspace', 8], delete: ['Delete', 46], up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39], home: ['Home', 36], end: ['End', 35], pageup: ['PageUp', 33], pagedown: ['PageDown', 34], insert: ['Insert', 45],
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, [`F${i + 1}`, 112 + i]])) }
// Marks by their names, and where they lie on the keyboard: some programs go by the place of a key, not by what it writes.
const MARKS = { '=': ['Equal', 187], '+': ['Equal', 187], '-': ['Minus', 189], '_': ['Minus', 189], ',': ['Comma', 188], '.': ['Period', 190], '/': ['Slash', 191], ';': ['Semicolon', 186], "'": ['Quote', 222], '[': ['BracketLeft', 219], ']': ['BracketRight', 221], '\\': ['Backslash', 220], '`': ['Backquote', 192] }, NAMED = { equal: '=', equals: '=', plus: '+', minus: '-', hyphen: '-', comma: ',', period: '.', dot: '.', slash: '/', backslash: '\\', semicolon: ';', quote: "'" }
const HOLD = { shift: { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }, cmd: { key: 'Meta', code: 'MetaLeft', windowsVirtualKeyCode: 91 }, alt: { key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 }, ctrl: { key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 } }
// Controls of the browser that take a value as a whole, and things one can choose in a list.
const VALUED = /^(range|date|time|month|week|datetime-local|color)$/, CHOICES = new Set(['option', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'treeitem']), GONE = 'gone'

// What the page says about a control. Runs inside the page.
// NAME: what it is called. HINT: what a button without a name is called in the page's own code, such as “icon-trash”.
const CONTROL = "a,button,input,select,textarea,label,summary,[role=button],[role=link],[role=menuitem],[role=tab],[role=checkbox],[role=switch],[onclick]"
const NAME = `(c=>{const by=(c.getAttribute('aria-labelledby')||'').split(/\\s+/).map(i=>i&&c.getRootNode().getElementById?.(i)?.innerText||'').join(' ').trim(),pic=c.querySelector('img[alt],[aria-label],svg title');return String(by||c.getAttribute('aria-label')||(/^(button|submit|reset|image)$/.test(c.type)&&(c.value||c.alt))||c.innerText||c.title||(pic&&(pic.getAttribute('alt')||pic.getAttribute('aria-label')||pic.textContent))||'').trim().slice(0,200)})`
const HINT = `(c=>[c,...c.querySelectorAll('img,svg,use,i,span')].slice(0,8).flatMap(n=>['title','data-testid','data-test','data-icon','data-action','data-tooltip','name','id','class','href','src'].map(a=>(a==='href'||a==='src')&&(n===c||/^data:/.test(n.getAttribute(a)||''))?'':String(n.getAttribute(a)||'').split('/').pop())).filter(Boolean).join(' ').slice(0,600))`
// shown: the words that can be seen on it, if its name for screen readers says something else. field: a place to write in, says:
// what it asks for. frame: where a part of the page comes from that belongs to another site.
const UP = "n=>n.assignedSlot||n.parentElement||(n.getRootNode()||{}).host"
const FACTS = `function(){const e=this.nodeType===1?this:this.parentElement||document.activeElement||document.body,near=q=>e.closest&&e.closest(q),up=${UP},around=q=>{let n=e;while(n&&!(n.matches&&n.matches(q)))n=up(n);return n},b=near('button,input'),f=near('form')||(b||e).form,s=f&&f.querySelector('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]'),d=around('a[download]'),k=around('${CONTROL}'),c=k||e,a=around('a')
  const text=n=>(${NAME})(n),hint=(${HINT})(c),way=a=>/^post$/i.test(String(a||'')),post=!!f&&way(b&&b.getAttribute('formmethod')||f.getAttribute('method')),submitter=!!b&&!!b.form&&(b.type==='submit'||b.type==='image'),href=a&&typeof a.href==='string'?a.href:'',how=a&&(a.dataset.method||a.dataset.turboMethod),acts=!!a&&((!!how&&!/^get$/i.test(how))||['hx-post','hx-put','hx-patch','hx-delete'].some(k=>a.hasAttribute(k)))
  const attr=(n,a)=>String(n.getAttribute&&n.getAttribute(a)||''),line=s=>String(s||'').replace(/\\s+/g,' ').trim(),field=!e.readOnly&&(e.tagName==='TEXTAREA'||(e.tagName==='INPUT'&&!/^(button|submit|reset|image|checkbox|radio|color|file|range)$/.test(e.type))||(e.isContentEditable&&!k)),inner=field||/^(INPUT|SELECT|TEXTAREA|IFRAME)$/.test(c.tagName)?'':line(c.innerText),shown=inner.length<=80&&inner.toLowerCase()!==line(text(c)).toLowerCase()?inner:''
  const says=field?line([...['aria-label','placeholder','aria-placeholder','data-placeholder'].map(a=>attr(e,a)),attr(e.querySelector('[data-placeholder]')||e,'data-placeholder')].join(' ')).slice(0,200):'',frame=/^(IFRAME|FRAME|EMBED|OBJECT)$/.test(e.tagName)?{src:String(e.src||e.data||''),title:attr(e,'title'),name:attr(e,'name')+' '+e.id,allow:attr(e,'allow')}:null
  const role=c.getAttribute&&c.getAttribute('role')||(c.tagName==='A'?'link':/^(checkbox|radio)$/.test(c.type)?c.type:'button'),press=c===e&&(/^(A|BUTTON|SUMMARY)$/.test(c.tagName)||/^(submit|button|reset|image|checkbox)$/.test(c.type||'')||/^(button|link|menuitem|tab|option|checkbox|switch)$/.test(role)&&c.hasAttribute('role'))
  // edit: one can write here now. cell: it belongs to a table of cells, 2 when that is certain. grid: no field, but it takes keys all the same.
  const writes=!/^(button|submit|reset|image|checkbox|radio|color|file|range)$/.test(e.type),edit=!e.disabled&&!e.readOnly&&(e.isContentEditable||e.tagName==='TEXTAREA'||(e.tagName==='INPUT'&&writes)),r0=e.getBoundingClientRect(),sheet=e.closest&&e.closest('[role=grid],[role=treegrid],[role=gridcell]')
  const large=()=>[...document.querySelectorAll('canvas,[role=grid],[role=treegrid]')].some(n=>{const r=n.getBoundingClientRect();return r.width*r.height>innerWidth*innerHeight*.25&&(+getComputedStyle(e).opacity<.1||r0.right<0||r0.bottom<0||r0.width<2||(r0.x>=r.x-3&&r0.y>=r.y-3&&r0.right<=r.right+3&&r0.bottom<=r.bottom+3))}),cell=edit&&r0.height<=60?sheet||large()?2:near('td,th')?1:0:0,grid=!edit&&(e.tagName==='CANVAS'||!!sheet||near('[role=application]'))
  // called: every name the field goes by, also the words of its label. What may not be filled in is known by that.
  const called=edit||e.tagName==='SELECT'?line([...['aria-label','placeholder','title','aria-placeholder'].map(a=>attr(e,a)),...attr(e,'aria-labelledby').split(/\\s+/).map(i=>i&&e.getRootNode().getElementById?.(i)?.innerText),...[...e.labels||[]].map(l=>l.innerText)].filter(Boolean).join(' ')).slice(0,300):''
  return{gone:!e.isConnected,called,edit,cell,grid:!!grid,empty:edit&&!String(e.isContentEditable?e.innerText:e.value).trim(),fixed:!!e.readOnly&&writes&&/^(INPUT|TEXTAREA)$/.test(e.tagName),type:e.type||'',long:!!(e.isContentEditable||e.tagName==='TEXTAREA'),autocomplete:(e.getAttribute&&e.getAttribute('autocomplete'))||'',name:(e.name||'')+' '+(e.id||''),post,submitter,submitLabel:s?text(s).slice(0,60):'',download:!!d,tag:e.tagName,hint,href,acts,shown,field,says,frame,focus:press?{label:text(c).replace(/\\s+/g,' ').slice(0,80),shown,role,url:href,submits:post&&submitter,hint,acts,tick:/^(checkbox|switch)$/.test(role)}:null}}`
// The control that has the focus, also inside the page's own components and in a part of the page that comes from the same site.
const FOCUSED = '(()=>{let e=document.activeElement||document.body;for(;;){let n=e.shadowRoot&&e.shadowRoot.activeElement;try{n=n||(e.contentDocument&&(e.contentDocument.activeElement||e.contentDocument.body))}catch{}if(!n)return e;e=n}})()'

// Drag and drop as web pages define it. Returns false for anything that just follows the mouse.
const DROP = `function(x,y){const e=(this.nodeType===1?this:this.parentElement).closest('[draggable=true]');if(!e)return false;const d=new DataTransfer(),at=(n,t,x,y)=>n.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,composed:true,dataTransfer:d,clientX:x,clientY:y}));const r=e.getBoundingClientRect(),to=document.elementFromPoint(x,y);if(!to)return false;at(e,'dragstart',r.x+r.width/2,r.y+r.height/2);at(to,'dragenter',x,y);at(to,'dragover',x,y);at(to,'drop',x,y);at(e,'dragend',x,y);return true}`
// How far a page is: what it says itself, and whether its own scripts have run.
const RAN = `[document.readyState,(performance.getEntriesByType('navigation')[0]||{}).domContentLoadedEventEnd>0]`, STILL = 300
const CUT = 'The user stopped this or said something new. Read it before going on.'

// What a step sends or cannot undo is said in risky. A step made of several presses hands it to the first of them, so that the
// question comes once, and before anything at all is done.
const vow = ({ risky, text }) => { let v = risky ? { risky, text } : {}; return () => { const now = v; v = {}; return now } }
// Does what has the focus take text? A button, a tick box or a list does something else with the same keys.
const takes = f => !f.focus && (f.edit || !/^(INPUT|SELECT)$/.test(f.tag)) && (f.edit || f.grid || /^(BODY|HTML|CANVAS)$/.test(f.tag)), slip = (t, f) => `Stopped before “${clip(t, 30)}”: ${f.focus?.label ? `“${clip(f.focus.label, 60)}”` : 'something that is no field'} has the cursor now, and keys would press it. Look before going on.`
// The words of the row that a control stands in, by which it is known again once the page has drawn itself anew. For several of
// the same name that is the largest part of the page that holds only this one of them. For a single one it is its line in a list.
const ROW = new Set(['row', 'listitem', 'article', 'treeitem', 'option'])
function rows(twins, places) {
  const up = ({ n, byId }) => byId.get(n.parentId), held = new Map()
  if (twins.length > 1) for (const e of twins) for (let p = places.get(e), n = p.n, i = 0; n && i < 400; n = up({ ...p, n }), i++) held.set(n, (held.get(n) ?? 0) + 1)
  for (const e of twins) {
    const p = places.get(e); let top = p.n
    for (let n = up(p), i = 0; n && i < 400; n = up({ ...p, n }), i++) if (twins.length > 1) { if (held.get(n) > 1) break; top = n } else if (ROW.has(String(n.role?.value).toLowerCase())) { top = n; break }
    const words = [], read = n => { if (!n || words.length > 60) return; if (n !== p.n) { if (!n.ignored && n.role?.value !== 'InlineTextBox' && n.name?.value) words.push(clip(n.name.value, 200)); for (const id of n.childIds ?? []) read(p.byId.get(id)) } }
    if (top !== p.n) read(top); e.row = [...new Set(words)].join(' ').slice(0, 600)
  }
  // alone: no other has these words in its row. plain: nor if the numbers in them are left out.
  const bare = e => e.row.replace(/\d+/g, '#'), count = (k, m = new Map()) => { for (const e of twins) m.set(k(e), (m.get(k(e)) ?? 0) + 1); return e => m.get(k(e)) === 1 }, whole = count(e => e.row), loose = count(bare)
  for (const e of twins) { e.alone = whole(e); e.plain = loose(e) }
}
const MOVED = 'The page changed while the question was open, so nothing was done. Look at it again.'
const MENU = 'If no button does what was asked, do a right_click at the very spot: maps and drawings often keep their menu there.'
const OWN = 'Some sites, YouTube among them, send only the start of a video to this browser. Do not settle for that: use play_and_watch now for the rest.'
export class Web extends EventEmitter {
  #next = 1
  #numbers = new Map()        // page element -> its number, for good
  #native = new Map()         // list box -> does it belong to the browser itself?
  approved = new Set()
  active = null
  files = new FileShow()
  embeds = new Set()          // sites where the embedded part may be used too

  constructor({ driver, ask, ownPort, draws, own = false, free = () => false, shows = () => false, pointer = null, covered = async () => false, system = process.platform }) { super(); Object.assign(this, { system, driver, ask, ownPort, draws, own, free, shows, pointer, covered, fresh: true }) }
  forget() { this.approved.clear(); this.embeds.clear(); this.target = this.tab = this.view = this.listed = null }

  tools = [
    { name: 'web_open', description: 'Open a web address in the Claudius browser and read the page. Go straight to an address you know instead of clicking through.', inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } } },
    { name: 'web_look', description: 'Read the page that is open: its controls, numbered, and its text. The list covers the whole page, not only the visible part. Use find on a long page.', inputSchema: { type: 'object', properties: { find: { type: 'string', description: 'Words to look for. Use | between alternatives.' }, picture: { type: 'boolean', description: 'Also get a picture of the browser window. Use it to see pictures, colours, layout, maps or games.' }, tab: { type: 'integer', description: 'Switch to this tab first.' } } } },
    { name: 'web_act', description: 'Do steps on the page that is open, in order. Send every step you already know in one call, including controls that only appear after an earlier step. The result comes when the page has settled, so do not add a wait at the end. On a map or a drawing it brings a fresh picture by itself, and says whether anything changed. If something popped up, popup says what it is and what can be pressed in it: deal with it in your next act. Optional cookies are turned down by Claudius itself.',
      inputSchema: { type: 'object', required: ['steps'], properties: { picture: { type: 'boolean', description: 'Also get a picture afterwards, for games, maps and drawings.' }, steps: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'object', required: ['do'], properties: {
        do: { type: 'string', enum: ['click', 'click_at', 'double_click', 'right_click', 'hover', 'drag', 'type', 'set', 'choose', 'key', 'scroll', 'wait', 'back', 'dialog'], description: 'type adds text to a field, or where the cursor is if you give no name; for a table use tabs between cells and line breaks between rows. set replaces what is in a field, and also sets a slider or a date. choose picks the option text from any kind of list, also from one that comes up while typing, and a day such as 7 March 2027 from any calendar: it opens the field and turns the months itself. click_at, double_click, right_click, hover, scroll, drag and type also work at x, y. On maps, drawings and lists, what no button offers is often in the menu of a right_click. dialog answers a message of the browser itself.' },
        name: { type: 'string', description: 'The control to use, by its exact name from the list, or words on the page that can be pressed. If you do not know the exact name, give several with | between them, such as "Skip|Skip Ad".' }, within: { type: 'number', description: 'Seconds to keep looking for the control, up to 60. It is pressed the moment it is there and can be pressed. Use this for a button that comes later, such as Skip in an advert, never a wait. Without it, a page that stands still is not waited for. For wait and scroll with until: how long at most.' },
        on: { type: 'integer', description: 'Its number from the list. Enough by itself, except for something that sends, pays or deletes: then give the name too.' },
        role: { type: 'string', description: 'With name, such as button or link, if different kinds share the name.' },
        text: { type: 'string', description: 'For type and set: the text. For choose: the option or the date. For dialog: the answer to type, if it asks for one.' },
        keys: { type: 'array', items: { type: 'string' }, description: 'For key, such as ["return"], ["down"] or ["cmd","a"].' }, ms: { type: 'integer', description: 'For key: hold it this long. For wait: how long, only for moving pictures. It ends early when the page has changed and stands still.' }, until: { type: 'string', description: 'For wait: go on as soon as these words appear, after 10 seconds at most. For scroll: go through a long list or page until these words are in view, however far that is. Use | between alternatives.' }, times: { type: 'integer', description: 'For key and clicks: how often.' },
        with: { type: 'array', items: { type: 'string', enum: ['shift', 'cmd', 'alt', 'ctrl'] }, description: 'Keys held during a click, drag or scroll, such as ["shift"] to choose a second thing too.' }, button: { type: 'string', enum: ['left', 'middle', 'right'] },
        x: { type: 'number' }, y: { type: 'number', description: 'A point in the latest picture, instead of a name.' }, to: { description: 'For drag: where to let go, a name or a point [x, y].' }, x2: { type: 'number' }, y2: { type: 'number', description: 'For drag: the same point as two numbers.' },
        path: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'For drag: one stroke through all these points [[x, y], …], for drawing by hand. For a circle give 8 to 12 points around it and the first one again at the end.' }, smooth: { type: 'boolean', description: 'With path: a round curve through the points instead of straight lines.' },
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'number', description: 'For scroll: how many screens. Over a map: turns of the wheel, up zooms in, about one step of zoom each.' },
        accept: { type: 'boolean', description: 'For dialog.' },
        risky: { type: 'string', description: 'Say here what this step sends, pays, publishes, deletes or cannot undo. The user is asked first.' } } } } } } },
    ...(process.platform === 'win32' ? [] : [PROGRAM]),        // there the second wall around such a program does not exist
    { name: 'watch_video', description: 'Watch the video on the page that is open. You get pictures from moments spread over it, each with its time, and the words spoken when it has captions. It jumps through the video, so a long one takes seconds. Call again with a shorter from and to for a closer look. Set live to watch for some seconds as things happen: a live stream, a game, an animation.',
      inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'Such as 1:20. Default: the start.' }, to: { type: 'string', description: 'Default: the end.' }, pictures: { type: 'integer', description: 'Up to 40. Default: one about every 7 seconds.' }, live: { type: 'integer', description: 'Seconds, up to 60.' } } } },
    { name: 'watch_file', description: 'Watch a video file on this computer in the same way.', inputSchema: { type: 'object', required: ['file'], properties: { file: { type: 'string', description: 'Full path. Only a file the user named.' }, from: { type: 'string' }, to: { type: 'string' }, pictures: { type: 'integer' } } } }
  ]

  async call(name, args, hands) {
    if (!this.driver.joined) this.target = this.tab = this.view = null
    if (name === 'chrome_tabs') return this.#mine(args, hands)
    if (name === 'web_open') return this.#open(String(args.url ?? ''), hands)
    if (name === 'watch_file') return this.#file(args, hands)
    if (!this.tab) return { error: 'No page is open yet. Use web_open.' }
    if (name === 'web_look') {
      if (args.tab) { const t = (await this.#tabs())[args.tab - 1]; if (!t) return { error: 'There is no such tab.' }; this.tab = t.tab_id }
      return this.#look(args)
    }
    if (name === 'watch_video') return this.#watch(args, hands)
    if (name === 'web_program') return this.#program(args, hands)
    if (name !== 'web_act') return { error: `Unknown tool: ${name}` }
    if (!Array.isArray(args.steps) && !args.steps?.flow) return { error: 'steps must be a list' }
    const at = await this.#where(); if (!at.url && !at.dialog) return { error: 'The browser does not answer. Open the page again with web_open.' }
    const gate = at.dialog ? null : await this.#admit(at.url); if (gate) return gate
    const seen = this.view, wrong = args.steps.flow ? null : check(args.steps, seen)
    if (wrong) return { status: 'failed', note: `Nothing was done. ${wrong}`, stepsDone: 0, stepsNotDone: args.steps.length }
    const drawn = !at.dialog && await this.#page(DRAWN), was = drawn ? await this.#glance() : null; this.drew = this.unseen = false; this.notes = []; this.kept = []; this.tool = this.stood = null; this.flat = !!drawn; this.first = was && { at: Date.now(), was }
    this.acted = null; this.active = this.pid; this.emit('using', this.site); if (this.orgTab !== this.tab) this.org = null
    await this.#reveal()
    if (this.draws?.()) { const spot = this.placing = this.#origin().then(o => { this.org = o; this.orgTab = this.tab }, () => {}); if (!this.org) await spot }
    if (this.org) this.pointer?.follow(async at => { const spot = await this.driver.place(this.tab); return !spot || !spot.showing || await this.covered(this.pid, spot.window, true, at) })
    const before = (await this.#tabs()).map(t => t.tab_id)
    let result
    try { result = await hands.run(args.steps.map(s => ({ ...s, web: this.own ? 'mine' : 'apart' })), s => check([s], seen)) } finally { this.active = null; this.emit('using', null) }
    const short = { status: result.status, note: result.note, stepsDone: result.done.length, stepsNotDone: result.notDone.length }
    if (result.status === 'stopped') return short
    const opened = (await this.#tabs()).find(t => !before.includes(t.tab_id))
    if (opened) { this.tab = opened.tab_id; short.newTab = 'A new tab opened and is now the one in use.' }
    // Many fields with suggestions only count what was chosen from their list, and forget the rest.
    for (const k of this.kept) if (this.view?.items && await this.#on(k.el, 'function(){return this.isConnected&&"value" in this?this.value:null}').catch(() => null) === '' && k.text.trim() && !result.done.some(s => s.do === 'key')) this.notes.push(`“${k.what}” is empty again: it only takes a choice from its list. Use choose with that text.`)
    if (this.notes.length) short.note = [short.note, ...new Set(this.notes)].filter(Boolean).join(' ')
    const drew = this.drew ? { was } : null, now = await this.#look({ picture: args.picture || this.unseen, hands, drew }, true)
    // Steps on a drawing or a map that left no trace at all did not do what was meant.
    if (drew?.same && short.status === 'done' && !now.controls && !now.gone) Object.assign(short, { status: 'no_change', note: [short.note, 'The steps were carried out, but nothing on the page or in the picture changed. Do not say it is done.', MENU].filter(Boolean).join(' ') })
    return { ...short, now }
  }

  // A program that Claude wrote plays or works here by itself. Each step it wants takes the same way
  // as Claude's own steps: through the hands, which can hold or end it, and past the same rules.
  shelf = new Shelf()
  async #program({ code, data, seconds, again, save, use }, hands) {
    const at = await this.#where(), gate = at.dialog ? { error: 'The page shows a message. Answer it with a dialog step first.' } : await this.#admit(at.url); if (gate) return gate
    const site = this.site, kept = use ? this.shelf.find(site, use) : null
    if (use && !kept) return { error: `No program called ${use} is kept for ${site}. Kept: ${this.shelf.of(site).map(p => p.name).join(', ') || 'none'}.` }
    const last = this.last?.site === site ? this.last : null, p = kept ? { site, name: kept.name, code: kept.code, data: kept.data, memory: { looks: structuredClone(kept.memory?.looks ?? {}) } } : again || (!code && save) ? last : { site, code: String(code ?? ''), memory: {} }
    if (!p?.code) return { error: 'There is no program yet. Send code.' }
    if (data && typeof data === 'object') p.data = data
    if (save && !code && !again) { this.shelf.keep({ site, name: clip(save, 60), code: p.code, data: p.data, memory: p.memory }); return { kept: save } }
    this.last = p; const epoch = hands.epoch, web = this.own ? 'mine' : 'apart', ctx = { ready: () => hands.ready(epoch), still: () => hands.epoch === epoch && !hands.paused && !hands.pendingSteers.size, vain: new Set() }
    if (!this.view) await this.#read(); this.tool = this.stood = this.first = null; this.flat = false
    let going = null; const step = s => going = (async () => { const r = await this.perform({ ...s, web }, ctx); if (!r.ok) throw new Error(r.message) })()
    const here = async () => { const w = await this.#where(); if (w.dialog) throw new Error('The page shows a message.'); if (!this.approved.has(siteOf(w.url))) throw new Error('The page moved to another site.'); return w }
    const map = () => { if (!this.shot) throw new Error('There is no picture yet. Return, and look with picture: true.'); return this.shot }
    const num = (...n) => { if (!n.every(Number.isFinite)) throw new Error('These must be numbers.') }
    const api = {
      key: (k, { hold, times } = {}) => step({ do: 'key', keys: Array.isArray(k) ? k : String(k).length > 1 ? String(k).split('+') : [String(k)], ms: hold, times }),
      click: (x, y, o) => { const at = typeof x === 'number', w = (at ? o : y) ?? {}; return step({ do: w.double ? 'double_click' : w.right ? 'right_click' : at ? 'click_at' : 'click', ...(at ? { x, y } : { name: String(x) }), with: w.with, times: w.times, ...(w.middle && { button: 'middle' }) }) },
      drag: (x, y, x2, y2, o = {}) => { num(x, y, x2, y2); return step({ do: 'drag', x, y, x2, y2, with: o?.with }) },
      path: (path, o = {}) => step({ do: 'drag', path, smooth: !!o?.smooth, with: o?.with }),
      hover: (x, y) => { num(x, y); return step({ do: 'hover', x, y }) },
      scroll: (direction, amount = 1, x, y) => step({ do: 'scroll', direction, amount, ...(x !== undefined && { x, y }) }),
      type: (name, text) => step({ do: 'set', name: String(name), text: String(text) }),
      // Is there such a control, or such words? Answers at once, and waits only for a page that is on its way.
      has: async name => { await this.#arrive(ctx.still); await here(); await this.#read(); await here(); const s = { do: 'click', name: String(name) }; return !aim(s, this.view).missing || !!await this.#written(s.name, 'any') },
      wait: ms => new Promise(r => setTimeout(r, Math.min(Math.max(Number(ms) || 0, 0), 60000))),
      read: async sel => {
        await here(); const { ratio, sx, sy } = this.shot ?? { ratio: 1, sx: 0, sy: 0 }, r = await this.#cdp('Runtime.evaluate', { expression: `(${READ})(${JSON.stringify(String(sel))},500)`, returnByValue: true })
        if (!Array.isArray(r.result?.value)) throw new Error(`That selector does not work: ${sel}`)
        return r.result.value.map(({ type, autocomplete, name, label, ...e }) => ({ ...e, value: e.value && privateField({ type, autocomplete, name, label }) ? '(hidden)' : e.value, x: Math.round((e.x - sx) / ratio), y: Math.round((e.y - sy) / ratio), w: Math.round(e.w / ratio), h: Math.round(e.h / ratio) }))
      },
      cells: async (x, y, w, h, rows, cols, { calm = true } = {}) => {
        num(x, y, w, h, rows, cols); if (rows < 1 || cols < 1 || rows * cols > 900 || w < 4 || h < 4) throw new Error('That grid is too large or too small.')
        await here(); const m = map(), clipTo = { x: x * m.ratio + m.sx, y: y * m.ratio + m.sy, width: w * m.ratio, height: h * m.ratio }, dots = this.dots ??= (await this.#page('devicePixelRatio')) || 1
        const scale = Math.min(1, Math.max(cols * 44 / clipTo.width, rows * 44 / clipTo.height)) / dots
        const look = async () => { const r = await this.#cdp('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { ...clipTo, scale } }); if (!r.data) throw new Error('The page gave no picture.'); return squares(png(Buffer.from(r.data, 'base64')), rows, cols) }
        // Two looks in a row that agree: nothing is moving any more.
        let now = await look(); if (calm) for (let was = '', end = Date.now() + 1500; Date.now() < end && ctx.still(); now = await look()) { const t = JSON.stringify(now); if (t === was) break; was = t }
        return now
      }
    }
    // Has anything changed on the page since the last time this was asked? Its words, what stands in its fields, and its picture.
    let seen = null; const moved = async () => { const now = { words: await this.#page("[...document.querySelectorAll('input:not([type=password]),select,textarea')].map(e=>e.value+(e.checked?'!':'')).join()+scrollX+','+scrollY+document.body.innerText"), pic: await this.#glance() }, old = seen; seen = now; return !old || old.words !== now.words || !!changes(old.pic, now.pic) }
    this.active = this.pid; this.emit('using', this.site); this.emit('doing', 'Working by itself, at full speed'); await this.#reveal(); const quick = this.org; this.org = null        // no pointer here: it would only slow this down
    let r; try { r = await runProgram({ code: p.code, memory: p.memory, data: p.data, seconds: Math.min(900, Math.max(5, seconds ?? 300)), api, moved, ready: ctx.ready, say: t => this.emit('doing', clip(t, 90)) }) } finally { this.active = null; this.org = quick; this.emit('using', null) }
    await Promise.race([going?.catch(() => {}), new Promise(k => setTimeout(k, 500))])        // the step it was in the middle of
    if (r.status === 'failed' && (hands.epoch !== epoch || hands.pendingSteers.size)) r.status = 'cut'        // it failed only because it was interrupted
    p.memory = r.memory; const status = r.status === 'cut' ? hands.epoch !== epoch ? 'stopped' : 'new_instruction' : r.status
    const short = { status, ...(r.value !== undefined && { value: r.value }), ...(r.error && { error: r.error }), steps: r.steps, seconds: +r.seconds.toFixed(1) }
    // What worked is kept for next time, when it can start at once.
    const name = save ? clip(save, 60) : p.name ?? (r.steps >= 30 && Object.keys(p.data ?? {}).length ? clip(await this.#page('document.title').catch(() => '') || 'last one', 40) : null)
    if (name && r.status !== 'failed') { p.name = name; this.shelf.keep({ site, name, code: p.code, data: p.data, memory: { looks: r.memory?.looks ?? {} } }); if (save) short.kept = save }
    if (status === 'stopped') return { ...short, note: 'The user pressed Stop. Do not continue unless they ask.' }
    short.note = { new_instruction: 'The user just said something new. Read it first. To go on with the program after that, call web_program with again: true.', time_up: 'Its time was up. If there is more to do, call web_program with again: true.', failed: 'Mend the program and send it again. Its memory was not kept.' }[status] ?? ''
    if (r.error) { const { error, ...rest } = short; return { ...rest, problem: error, now: await this.#look({ picture: true }, true) } }
    return { ...short, now: await this.#look({ picture: true }, true) }
  }

  // Asks once per site. Blocked sites are refused without asking.
  async #admit(url) {
    const why = blockedSite(url, this.ownPort, this.own), site = siteOf(url)
    if (url === 'about:blank') return { error: 'No page is open yet. Use web_open.' }
    if (why) return { error: `${site ?? 'That address'} is off limits because ${why}. Tell the user.` }
    if (!this.approved.has(site)) {
      const a = await this.ask({ kind: 'app', title: `Let Claudius use ${site}${this.own ? ' in your own Chrome' : ''}?`, detail: `${this.own ? 'If you are signed in there, it can see and do what you can. It works there until you close Claudius.' : 'It can read and use this website until you close Claudius.'} Address: ${clip(url, 160)}` })
      if (a !== 'yes') return { error: a === 'no' ? `The user did not allow ${site}. Do not ask again unless they bring it up.` : 'The user said something new or stopped. Read it before going on.' }
      this.approved.add(site)
    }
    this.site = site
    return null
  }

  async #open(url, hands) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`
    const epoch = hands.epoch, gate = await this.#admit(url); if (gate) return gate
    const deed = needsYesToOpen(url, this.own)
    if (deed) { const a = await this.ask({ kind: 'step', title: `${deed.question}?`, ...(deed.firm && { firm: true }), detail: `On ${this.site}. Address: ${clip(url, 160)}` }); if (a !== 'yes') return { error: a === 'no' ? 'The user said no to this address. Do not try it another way.' : CUT } }
    if (!await hands.ready(epoch)) return { error: 'The user stopped this or said something new.' }
    const problem = await this.#browser(); if (problem) return { error: problem }
    await this.#reveal(); if (!await hands.ready(epoch)) return { error: 'The user stopped this or said something new.' }
    const r = await this.#cdp('Page.navigate', { url })
    if (r.dialog) return this.#look({}, false, true)         // the page that was open asks something first
    if (!r.ok) return { error: clip(r.text, 300) }
    if (r.errorText) return { error: `The page did not open: ${clip(r.errorText, 120)}` }
    this.did = Date.now(); if (r.isDownload) return { note: 'That address is a file, not a page. It may have been downloaded.' }
    const seen = await this.#look({ hands }, false, true), kept = seen.error ? [] : this.shelf.of(this.site).slice(-3).map(p => ({ name: p.name, data: p.data }))
    return kept.length ? { ...seen, keptPrograms: kept, about: 'These programs worked on this site before. For the same game or job, do not write a new one: look with picture: true, then run web_program with use and fresh data of the same form.' } : seen
  }

  // Makes sure there is a browser and a tab to work in.
  async #browser() {
    const problem = await this.#join(); if (problem) return problem
    if (this.tab && this.driver.made(this.tab)) return null       // never leaves a page the person opened themselves
    this.view = null; this.tab = await this.driver.window(); this.emit('raised'); return this.tab ? null : 'Chrome did not open a window.'
  }

  async #join() {
    if (this.own && !this.driver.joined) this.emit('doing', 'Connecting. If Chrome asks, press Allow there')
    // Chrome may be asking the person whether Claudius may connect. No task waits for that answer.
    const problem = await Promise.race([this.driver.connect(), ...this.own ? [wait(4000).then(() => 'Chrome is asking the user whether Claudius may connect, and they have not answered yet. Do not wait for it. Go on with web_open, which works without that connection.')] : []]); if (problem) { this.target = this.tab = this.view = null; return problem }
    this.pid = this.driver.pid; this.target = 'chrome'; return null
  }
  // The tabs the person has open in their own Chrome: a list first, then one of them to work in.
  async #mine({ use }, hands) {
    const epoch = hands.epoch, problem = await this.#join(); if (problem) return { error: problem }
    if (!this.approved.has('your tabs')) {
      const a = await this.ask({ kind: 'app', title: 'Let Claudius see which tabs are open in your Chrome?', detail: 'It sees their titles and websites, except in private windows. To read a page it still needs your OK for that website.' })
      if (a !== 'yes') return { error: a === 'no' ? 'The user does not want you to see their tabs. Ask for the address instead.' : 'The user said something new or stopped. Read it before going on.' }
      this.approved.add('your tabs')
    }
    if (!await hands.ready(epoch)) return { error: CUT }
    if (use !== undefined) {
      const t = this.listed?.[use - 1]; if (!t) return { error: 'There is no tab with that number. List them first.' }
      if (blockedSite(t.url, this.ownPort, true)) return { error: 'That tab is off limits.' }
      this.driver.use(t.id); this.tab = t.id; this.view = null; return this.#look({}, false, true)
    }
    this.listed = (await this.driver.tabs()).sort((a, b) => b.front - a.front)
    return { tabs: this.listed.map((t, i) => `${i + 1} ${blockedSite(t.url, this.ownPort, true) ? '(off limits)' : `${clip(t.title, 80)} · ${siteOf(t.url)}`}${t.front ? ' (in front now)' : ''}`), note: 'Call again with use to work in one of them.' }
  }

  async #tabs() {
    const r = await this.driver.call('get_browser_state', {})
    return r.data.tabs ?? []
  }

  async #cdp(method, params = {}) {
    const r = await this.driver.call('browser_cdp', { tab_id: this.tab, method, params })
    return { ...(r.data.result ?? {}), ok: r.ok && r.data.status !== 'refused' && !r.data.refusal, text: r.data.refusal?.message ?? r.text, dialog: r.data.refusal?.detail?.dialog, epoch: r.data.nav_epoch }
  }

  async #where() { const { frameTree, dialog, epoch } = await this.#cdp('Page.getFrameTree'); return { epoch, url: frameTree?.frame?.url ?? '', loader: frameTree?.frame?.loaderId, tree: frameTree, dialog } }

  // Reads the page and refreshes the numbers. Never changes the page.
  async #read() {
    const at = await this.#where()
    if (at.dialog) return { ...at, shown: [`· pop-up message ${JSON.stringify(clip(at.dialog.message, 300))}`], items: new Map() }
    const frames = [at.tree?.frame, ...(at.tree?.childFrames ?? []).filter(f => !f.frame.adFrameStatus || f.frame.adFrameStatus.adFrameType === 'none').slice(0, 4).map(f => f.frame)].filter(Boolean)
    const trees = await Promise.all(frames.map((f, i) => this.#cdp('Accessibility.getFullAXTree', i ? { frameId: f.id } : {})))
    // A list box of the page's own holds options that can be pressed. In one of the browser they cannot, they are chosen.
    const lists = trees.flatMap(t => t.nodes ?? []).filter(n => /^(combobox|listbox)$/i.test(n.role?.value ?? '') && n.backendDOMNodeId && !this.#native.has(n.backendDOMNodeId)).slice(0, 60)
    await Promise.all(lists.map(async n => this.#native.set(n.backendDOMNodeId, (await this.#cdp('DOM.describeNode', { backendNodeId: n.backendDOMNodeId })).node?.nodeName === 'SELECT')))
    const items = new Map(), shown = [], places = new Map(); let shape = ''
    trees.forEach((t, i) => { if (t.nodes) this.#list(t.nodes, `${at.loader}:${frames[i].id}:${frames[i].loaderId}`, items, shown, places); if (!i) shape = `${shown.length}|${shown.at(-1)}` })
    const same = this.view?.loader === at.loader && this.view?.tab === this.tab
    this.view = { at: Date.now(), epoch: at.epoch, loader: at.loader, tab: this.tab, url: at.url, items, seen: new Set(shown), told: same ? this.view.told : null, said: same ? this.view.said : null, past: same ? this.view.past : new Map() }
    const twins = new Map(); for (const [n, e] of items) { const k = `${e.role}|${labelOf(e)}`, l = twins.get(k) ?? []; e.nth = l.length; l.push(e); twins.set(k, l); this.view.past.set(n, e) } for (const l of twins.values()) { for (const e of l) e.of = l.length; rows(l, places) }
    return { ...at, shown, items, shape, title: trees[0]?.nodes?.[0]?.name?.value, unread: trees.filter(t => !t.nodes).length }
  }

  #list(nodes, page, items, shown, at) {
    const byId = new Map(nodes.map(n => [n.nodeId, n])), kids = n => (n.childIds ?? []).map(id => byId.get(id)).filter(Boolean)
    let text = []
    const flush = () => { const t = clip(text.join(' '), 400); text = []; if (t) shown.push(`· ${t}`) }
    const visit = (n, quiet, depth) => {
      if (depth > 400) return
      const kind = String(n.role?.value ?? '').toLowerCase(), name = n.ignored ? '' : clip(n.name?.value)
      if (n.ignored) return kids(n).forEach(c => visit(c, quiet, depth + 1))
      if (kind === 'inlinetextbox') return
      if (kind === 'statictext') { if (!quiet && name) text.push(clip(n.name.value, 400)); return }
      if (USE.has(kind) && n.backendDOMNodeId) {
        flush()
        const key = `${page}:${n.backendDOMNodeId}`; let no = this.#numbers.get(key); if (!no) this.#numbers.set(key, no = this.#next++)
        const prop = Object.fromEntries((n.properties ?? []).map(p => [p.name, p.value?.value]))
        const raw = clip(n.value?.value, 120), value = raw && (/^[•●*]+$/.test(raw) || privateField({ label: name })) ? '(hidden)' : raw
        const options = (kind === 'combobox' || kind === 'listbox') && this.#native.get(n.backendDOMNodeId) ? nodes.length < 6000 && [...walk(n)].filter(c => c.role?.value === 'option').map(c => clip(c.name?.value, 40)).filter(Boolean) : []
        items.set(no, { role: kind, label: name, value, node: n.backendDOMNodeId, url: prop.url, enabled: prop.disabled !== true }); at.set(items.get(no), { n, byId })
        shown.push(`${no} ${kind}${name ? ` "${name}"` : ''}${value && value !== name ? ` = ${JSON.stringify(value)}` : ''}${options?.length ? ` options: ${options.slice(0, 15).join(' / ')}${options.length > 15 ? ' / …' : ''}` : ''}${STATES.filter(s => prop[s] === true || prop[s] === 'true').map(s => ` (${s})`).join('')}${prop.disabled ? ' (disabled)' : ''}`)
        return options?.length || /^(date|datetime|inputtime|colorwell)$/.test(kind) ? undefined : kids(n).forEach(c => visit(c, !!name || quiet, depth + 1))
      }
      const mark = ['heading', 'dialog', 'alertdialog', 'alert'].includes(kind)
      if (mark) { flush(); if (name) shown.push(`· ${kind} "${name}"`) } else if (kind === 'image' && name && !quiet) text.push(`[picture: ${name}]`)
      const block = mark || ['paragraph', 'listitem', 'row', 'article', 'section', 'main', 'navigation', 'form', 'region', 'table', 'list'].includes(kind)
      if (block) flush()
      kids(n).forEach(c => visit(c, quiet || (mark && kind === 'heading' && !!name), depth + 1))
      if (block) flush()
    }
    function* walk(n, d = 0) { if (d < 8) for (const c of kids(n)) { yield c; yield* walk(c, d + 1) } }
    if (nodes[0]) visit(nodes[0], false, 0)
    flush()
  }

  // Waits while the page is on its way to another one. Presses are quicker than most websites.
  async #arrive(still = () => true, limit = 10000) {
    for (const end = Date.now() + limit; this.driver.going(this.tab); await wait(8)) if (!still() || Date.now() > end) return false
    return true
  }

  // Waits until the page can be used and has stopped changing, but not for long. Only the page itself counts:
  // adverts in it never stand still, and because of those many pages say very late, or never, that they are complete.
  // So a page counts as ready when its own scripts have run, it has things to use, and it has kept its form for a moment.
  async #settle(limit, enough) {
    const t0 = Date.now(), end = t0 + limit; let last = null, since = t0
    for (;;) {
      await this.#arrive(() => Date.now() < end)
      const [ready, ran] = await this.#page(RAN) ?? [], r = await this.#read(), now = `${r.loader}|${r.shape}`; if (now !== last) since = Date.now()
      const usable = ran && Date.now() - since >= STILL && [...r.items.values()].filter(e => e.label && e.enabled).length >= 3
      const loaded = ready === 'complete' || usable || (ready === 'interactive' && Date.now() - t0 > enough)
      r.whole = ready === 'complete'; if (r.dialog || (loaded && now === last && r.shown.length) || Date.now() > end) return r
      last = now; await wait(40)
    }
  }

  // What lies in front of the page, with the numbers of what can be pressed in it.
  async #overlays(items) {
    const list = await this.#page(OVERLAYS); if (!Array.isArray(list)) return []
    for (const [i, o] of list.entries()) {
      const id = (await this.#cdp('Runtime.evaluate', { expression: OVERLAY(i) })).result?.objectId, node = id && (await this.#cdp('DOM.describeNode', { objectId: id, depth: -1, pierce: true })).node, ids = new Set(), words = [], add = n => { if (!n || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(n.nodeName)) return; ids.add(n.backendNodeId); if (n.nodeType === 3 && n.nodeValue?.trim()) words.push(n.nodeValue.trim()); for (const c of [...n.children ?? [], ...n.shadowRoots ?? [], n.contentDocument]) add(c) }; add(node)
      if (!o.text && o.frame && words.length) { const t = words.join(' ').replace(/\s+/g, ' '); o.text = clip(t, 300); o.cookie = ABOUT_COOKIES.test(t) }        // the page itself cannot read into the frame
      // Names are often filled in a moment after the pop-up appears, so they are read once more.
      const names = () => Promise.all([...items.values()].filter(e => ids.has(e.node) && PRESS.has(e.role)).slice(0, 24).map(async e => { const x = (await this.#cdp('Accessibility.getPartialAXTree', { backendNodeId: e.node, fetchRelatives: false })).nodes?.find(x => x.backendDOMNodeId === e.node), t = clip(x?.name?.value); if (t && t !== labelOf(e)) e.label = t }))
      const vague = () => { const l = [...items.values()].filter(e => ids.has(e.node) && e.role === 'button').map(labelOf); return l.some((t, i) => t === 'Submit' || (t && l.indexOf(t) !== i)) }; await names(); for (let k = 0; k < 3 && vague(); k++) { await wait(200); await names() }
      o.items = [...items].filter(([, e]) => ids.has(e.node)).map(([n, e]) => { e.front ??= i; return { n, label: labelOf(e), role: e.role, node: e.node, enabled: e.enabled } }); o.blind = !o.items.some(e => e.label); o.press = o.items.filter(e => PRESS.has(e.role) || /box|slider/.test(e.role))
    }
    return list
  }
  // Optional cookies are turned down at once, where the notice has a button for that. Gives true when it did.
  async #cookies(over, still = () => true) {
    const o = over.find(o => o.cookie), e = o && best(o.press.filter(e => e.enabled !== false), DECLINE); if (!e || !still()) return false
    this.emit('doing', 'Turning down optional cookies'); if (await this.#click(e, e.label)) return false
    for (const end = Date.now() + 1500; Date.now() < end; await wait(60)) if (!((await this.#page(OVERLAYS)) ?? []).some(o => o.cookie)) return true
    return false
  }

  async #look({ find, picture, hands, drew }, onlyChanges = false, fresh = false) {
    const told = fresh ? null : this.view?.told, loader = this.view?.loader
    let r = await this.#settle(fresh ? 9000 : onlyChanges ? 3500 : 2500, fresh ? 2500 : 300)
    // Following a link can lead to a new site. Nothing on it is passed on before the user agrees.
    const gate = r.dialog ? null : await this.#admit(r.url)
    if (gate) { this.view = null; return gate }
    let over = r.dialog ? [] : await this.#overlays(r.items), declined = false
    if (hands && over.some(o => o.cookie) && this.asked !== r.loader) { this.asked = r.loader; const epoch = hands.epoch; if (await hands.ready(epoch) && await this.#cookies(over, () => hands.epoch === epoch)) { declined = true; r = await this.#settle(1500, 300); over = r.dialog ? [] : await this.#overlays(r.items) } }
    if (!r.dialog) { this.view.told = new Set(r.shown); this.view.over = over }
    const tabs = await this.#tabs(), base = { page: clip(r.title, 120), address: clip(r.url, 200) }
    if (tabs.length > 1) base.tabs = tabs.map((t, i) => `${i + 1}${t.tab_id === this.tab ? ' (this one)' : ''} ${this.approved.has(siteOf(t.url)) ? clip(t.title, 60) : siteOf(t.url) ?? 'blank'}`)
    if (r.dialog) base.popup = `This page shows a message: “${clip(r.dialog.message, 300)}” Nothing else works until it is answered with a dialog step: accept true or false${r.dialog.kind === 'prompt' ? ', and text' : ''}.`
    if (declined) base.cookies = 'Claudius turned down the optional cookies.'
    if (over.length) base.popup = over.map(o => `“${o.text || 'No text'}” is in front of the page. ${o.blind ? 'Its buttons cannot be read. Find them in the picture and use click_at.' : `In it: ${o.press.slice(0, 16).map(e => `${e.n} ${e.label ? `“${e.label}”` : `(${e.role} without a name)`}${e.enabled === false ? ' (disabled)' : ''}`).join(', ') || 'nothing to press'}.`}`).join(' ')
    if (over.some(o => o.blind)) picture = true
    // What is only drawn cannot be read as a list. So the picture comes along: when the page opens, and after steps in the drawing.
    const drawn = !r.dialog && (fresh || drew) && await this.#page(DRAWN), after = drawn && drew?.was ? await this.#calm() : null; if (drawn) picture = true
    if (fresh && r.whole === false) base.loading = 'Ready to use, but the rest of the page may still be loading. Only if something you need is missing, look again.'
    if (r.unread) base.partial = 'Part of this page is embedded from another site and could not be read.'
    if (r.dialog) { this.view = null; return base }
    report(base, { shown: r.shown, items: r.items, told: loader === r.loader ? told : null, find, onlyChanges })
    this.view.said = new Map([...r.items].map(([n, e]) => [n, labelOf(e)]))
    // Maps and drawings keep much where no list of controls shows it.
    const spots = drawn || (find && /^Nothing here matches/.test(base.note ?? '') && await this.#page(DRAWN)); if (spots && !drew) base.hint = MENU
    if (find && /^Nothing here matches/.test(base.note ?? '')) { const list = await this.#page(MORE); if (list) base.note += ` But the list ${list.name ? `“${clip(list.name, 60)}” ` : ''}on this page holds more than it shows: web_act with a scroll step and until finds words in it.` }
    if (picture) { const p = await this.#picture(); if (p) { base.image = p; base.picture = `${p.w} by ${p.h}. Steps with x, y use its points.`; const c = after && changes(drew.was, after); if (after) { drew.same = !c; base.picture += c ? ` What changed lies between x ${Math.round(c.x * p.w)} and ${Math.round((c.x + c.w) * p.w)}, y ${Math.round(c.y * p.h)} and ${Math.round((c.y + c.h) * p.h)}.` : ' Nothing in it changed.' } if (drawn && drew) base.judge = 'Only this picture shows whether it worked. Look at it before you say so.' } }
    return base
  }

  // The visible part of the page as a picture, never larger than Claude sees it, so points in it stay exact.
  async #picture(size = 1200, n = 1) {
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport, dots = (await this.#page('devicePixelRatio')) || 1; if (!v) return null
    if (n > 1) size = side(n, v.clientWidth / v.clientHeight, size)
    const k = Math.min(1, size / Math.max(v.clientWidth, v.clientHeight)), r = await this.#cdp('Page.captureScreenshot', { format: 'jpeg', quality: 65, clip: { x: v.pageX, y: v.pageY, width: v.clientWidth, height: v.clientHeight, scale: k / dots } }); if (!r.data) return null
    this.shot = { ratio: 1 / k, sx: v.pageX, sy: v.pageY, loader: this.view?.loader }
    return { data: r.data, mimeType: 'image/jpeg', w: Math.round(v.clientWidth * k), h: Math.round(v.clientHeight * k) }
  }

  #page(expression) { return this.#cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then(r => r.result?.value) }

  // Watching a video: jump to moments spread over it, take a picture at each, and read the captions.
  async #watch({ from, to, pictures, live }, hands) {
    const epoch = hands.epoch, ready = () => hands.ready(epoch), at = await this.#where()
    if (at.dialog) return { error: 'The page shows a message. Answer it first.' }
    const gate = await this.#admit(at.url); if (gate) return gate
    const say = text => this.emit('doing', text)
    this.emit('using', this.site)
    try {
      if (live) {
        const n = Math.min(40, Math.max(1, Math.round(pictures ?? 14))), seconds = Math.min(60, Math.max(1, live)); say(`Watching for ${seconds} seconds`)
        const r = await sample({ seconds, pictures: n, ready, take: async () => { const w = await this.#where(); return !w.dialog && !blockedSite(w.url, this.ownPort, this.own) && this.approved.has(siteOf(w.url)) ? this.#picture(800, n) : null } })
        return { watched: `${seconds} s as it happened`, pictures: r.images.length, ...(r.cut && { note: CUT }), ...(r.images.length < 2 && !r.cut && { note: 'Nothing moved.' }), images: r.images }
      }
      let v = await this.#page(ABOUT)
      if (!v) return { error: 'There is no video on this page, or it is inside an embedded page. Open the video’s own page, or set live to watch the page as it is.' }
      if (v.advert) {
        const muted = await this.#page(MUTED); say('Waiting for the advert to finish'); await this.#page(ADVERT)
        for (const end = Date.now() + 60000; v?.advert && Date.now() < end;) { if (!await ready()) return { note: CUT }; await wait(500); v = await this.#page(ABOUT) }
        await this.#page(AFTER(0, muted)); if (!v || v.advert) return { error: 'An advert is still playing. Try again in a moment, or press Skip if the page offers it.' }
      }
      if (!v.loaded) return { error: 'The video did not load.' }
      if (!v.length) return { error: 'This is a live stream, so it has no beginning or end. Set live to watch it for some seconds.' }
      const a = moment(from) ?? 0, b = Math.min(moment(to) ?? v.length, v.length)
      if (!(b > a)) return { error: `The video is ${clock(v.length)} long. Give from and to within that, such as 1:20.` }
      const n = Math.min(40, Math.max(1, Math.round(pictures ?? Math.min(40, Math.max(10, (b - a) / 7)))))        // one about every seven seconds, so that no scene is skipped
      const words = this.#page(WORDS), images = []; let black = 0, cut = false, ended = null
      const rows = await words
      for (const t of spread(a, b, n)) {
        if (!await ready()) { cut = true; break }
        say(`Watching ${clock(t)} of ${clock(v.length)}`)
        let f = await this.#page(FRAME(t, 640, n)); if (f?.late && !f.gone && await ready()) f = await this.#page(FRAME(t, 640, n))
        if (!f || f.late) { if (await ready()) ended = t; else cut = true; break }
        const p = f.box ? await this.#picture(800, n) : f
        if (f.black) black++
        if (typeof p?.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(p.data)) images.push({ label: clock(f.at), data: p.data, mimeType: 'image/jpeg' })
      }
      await this.#page(AFTER(v.at))
      const said = spoken(rows, a, b, clip), last = images.at(-1)?.label
      if (!cut) this.emit('loose', ['video', ended === null ? null : `The video “${clip(await this.#page('document.title'), 80)}” was seen only up to ${last ?? clock(a)}, and ${clock(a)} to ${clock(b)} was asked for. Watch the rest with play_and_watch, from ${last ?? clock(a)}.`])
      if (ended !== null && !images.length) return { error: `The video did not load at ${clock(ended)}. ${OWN}`, ...(said.length && { spoken: said }) }
      return { video: clip(await this.#page('document.title'), 120), length: clock(v.length), watched: ended === null && !cut ? `${clock(a)} to ${clock(b)}` : `${clock(a)} to ${last ?? clock(a)} only`, pictures: images.length,
        spoken: said.length ? said : 'No captions, so you do not know what was said. Tell the user that.',
        note: [cut && CUT, ended !== null && `The site stopped sending the video: nothing after ${last} was seen. This is not the whole of what was asked. ${OWN}`, black > images.length / 2 && 'The pictures are black: this video is protected against being captured.', 'The video is paused where it was before.'].filter(Boolean).join(' '), images }
    } finally { this.emit('using', null) }
  }

  // A video file on this computer, shown in the Claudius browser and then watched there.
  async #file({ file, ...args }, hands) {
    file = String(file ?? '').replace(/^~(?=\/)/, process.env.HOME ?? '~')
    if (!/^(\/|[A-Za-z]:\\)/.test(file)) return { error: 'Give the full path of the file.' }
    const odd = this.system === 'win32' && Places.prototype.odd(file); if (odd) return { error: `This file is not opened: ${odd}.` }        // asking for one on another computer would already send it the person's name
    if (!VIDEO_FILE.test(file)) return { error: 'Only video files can be watched: mp4, mov, m4v, webm, mkv.' }
    if (!this.approved.has(file)) {
      const a = await this.ask({ kind: 'app', title: 'Let Claudius watch this video file?', detail: clip(file, 200) })
      if (a !== 'yes') return { error: a === 'no' ? 'The user did not allow this file.' : 'The user said something new or stopped. Read it before going on.' }
      this.approved.add(file)
    }
    let address; try { address = await this.files.add(file) } catch (e) { return { error: e.code === 'ENOENT' ? 'There is no such file.' : `The file could not be opened: ${e.code ?? e.message}` } }
    this.approved.add(siteOf(address))
    const r = await this.#open(address, hands); if (r.error) return r
    const w = await this.#watch(args, hands)
    return w.error === 'The video did not load.' ? { error: 'The file opened, but this kind of video cannot be shown here.' } : w
  }

  // What plays in the tabs Claudius works in: how many players there are, or how many an order changed.
  async media(kind) {
    if (!this.driver.joined) return 0
    const all = await Promise.all((await this.#tabs()).map(async t => { const r = await this.driver.call('browser_cdp', { tab_id: t.tab_id, method: 'Runtime.evaluate', params: { expression: PLAYERS(kind), returnByValue: true, userGesture: true } }).catch(() => null); return r?.data?.result?.result?.value || 0 }))
    return all.reduce((a, b) => a + b, 0)
  }

  // Where controls are on the screen, for drawing on top of them.
  async #origin() {
    const spot = await this.driver.place(this.tab), w = spot?.window
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport
    if (w && v && w.bounds.width - v.clientWidth > 40) return null        // a side panel is open, so the place of the page is not certain
    return w && v ? { window: w, x: w.bounds.x + (w.bounds.width - v.clientWidth) / 2, y: w.bounds.y + w.bounds.height - v.clientHeight, w: v.clientWidth, h: v.clientHeight, sx: v.pageX, sy: v.pageY, away: spot?.showing === false } : null
  }
  async #box(node) {
    const q = (await this.#cdp('DOM.getContentQuads', { backendNodeId: node })).quads?.[0]; if (!q) return null
    const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]], x = Math.min(...xs), y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  async spots(marks) {
    if (!this.tab) return { error: 'No page is open.' }
    const at = await this.#where(), gate = at.dialog ? { error: 'Answer the message on the page first.' } : await this.#admit(at.url); if (gate) return gate
    await this.#read(); const loader = this.view.loader, shot = this.shot?.loader === loader ? this.shot : null, found = []
    for (const m of marks) {
      if (m.name || m.on !== undefined) { const t = target(m, this.view); if (!t.el) return { error: t.wrong ?? t.missing }; found.push({ node: t.el.node }) }
      else if (!shot) return { error: 'Take a picture of the page first, or name the control.' }
      else found.push({ from: shot, at: [m.x, m.y, m.x2, m.y2].map(n => n === undefined ? n : n * shot.ratio) })
    }
    const first = found.find(f => f.node); if (first) await this.#cdp('DOM.scrollIntoViewIfNeeded', { backendNodeId: first.node })
    await this.driver.show(this.tab); await wait(200)
    const start = await this.#origin(); if (!start) return { error: 'The page could not be found on the screen. A side panel in Chrome may be open.' }
    return { pid: this.pid, own: true, window: start.window, find: async () => {
      if (this.view?.loader !== loader || this.active) return this.view?.loader !== loader ? null : undefined
      const o = await this.#origin(); if (!o) return null
      return { window: o.window, spots: await Promise.all(found.map(async f => {
        if (o.away) return null
        const b = f.node ? await this.#box(f.node) : { x: f.at[0] + f.from.sx - o.sx, y: f.at[1] + f.from.sy - o.sy, x2: f.at[2] + f.from.sx - o.sx, y2: f.at[3] + f.from.sy - o.sy, w: 0, h: 0 }
        if (!b || b.x + b.w < 0 || b.y + b.h < 0 || b.x > o.w || b.y > o.h) return null
        return { x: b.x + o.x, y: b.y + o.y, w: b.w, h: b.h, ...(b.x2 >= 0 && { x2: b.x2 + o.x, y2: b.y2 + o.y }) }
      })) }
    } }
  }

  #on(el, code, args = []) {       // runs a small function on one element
    return this.#cdp('DOM.resolveNode', { backendNodeId: el.node }).then(o => o.object
      ? this.#cdp('Runtime.callFunctionOn', { objectId: o.object.objectId, functionDeclaration: code, arguments: args.map(value => ({ value })), returnByValue: true }).then(r => r.result?.value) : undefined)
  }

  // Is this control switched off right now?
  async #off(el, probe) {
    const n = (probe ?? await this.#cdp('Accessibility.getPartialAXTree', { backendNodeId: el.node, fetchRelatives: false })).nodes?.[0]
    return !!n?.properties?.some(p => p.name === 'disabled' && p.value?.value === true)
  }

  // One step. Called by the hands, which already handled pause, steer and stop. more: what a step made of others passes on.
  async perform(step, ctx, more = {}) {
    const t = tame(step); if (t.wrong) return { ok: false, message: t.wrong }
    const r = await this.#step(t.step, ctx, more); if (r.ok) { this.first = null; if (!['wait', 'scroll', 'hover'].includes(t.step.do)) this.did = Date.now() } return r
  }
  async #step(step, ctx, more) {
    this.ctx = ctx; if (step.times > 1 && CLICKS.has(step.do)) return this.#repeat(step, ctx)
    const late = () => ({ ok: false, message: ctx.still() ? 'The next page is taking long to load. Look again in a moment.' : 'The user stopped this or said something new.' })
    const arrived = async () => { while (!await this.#arrive(ctx.still)) if (ctx.still() || await onward(ctx) === null) return false; return true }
    if (!await arrived()) return late()
    // Suggestions come up a moment after the typing. The next step waits for them, or they would come up in the middle of it.
    const typed = this.typed; if (typed && !['key', 'wait'].includes(step.do)) { this.typed = null; if (typed.loader === this.view?.loader) while (Date.now() - typed.at < 500 && ctx.still() && !await this.#page(OFFERS)) await wait(30) }
    // A quiet command first: it shows whether the page moved on or a message is open.
    const known = step.do === 'click' && this.view && aim(step, this.view).el
    let probe = known ? await this.#cdp('Accessibility.getPartialAXTree', { backendNodeId: known.node, fetchRelatives: false }) : null
    let at = probe?.ok && probe.epoch === this.view.epoch ? this.view : await this.#where()
    // A message may take a moment to come up after the press that caused it. It is waited for, so that what it says is checked too.
    if (step.do === 'dialog') for (let end = Date.now() + Math.min(step.within ?? 3, 60) * 1000; !at.dialog && Date.now() < end; at = await this.#where()) { const n = await onward(ctx); if (n === null) return late(); end += n; await wait(40) }
    if (this.driver.going(this.tab)) { if (!await arrived()) return late(); at = await this.#where() }
    if (at.dialog && step.do !== 'dialog') return { ok: false, message: `The page shows a message: ${clip(at.dialog.message, 200)}. Answer it with a dialog step first.` }
    if (!at.dialog && (blockedSite(at.url, this.ownPort, this.own) || !this.approved.has(siteOf(at.url)))) return { ok: false, message: 'The page moved to another site. Look at it before going on.' }
    if (step.do === 'wait') return this.#pause(step, ctx)
    let found = more.loose ? { loose: more.loose } : aim(step, this.view)
    if (this.view?.loader !== at.loader && !at.dialog) { if (step.on !== undefined) return { ok: false, message: 'The page has changed. Look again.' }; found = step.name && !pointed(step) ? { missing: `There is no control called “${clip(step.name)}” here.` } : {} }
    // The number of something that the page has drawn anew since.
    if (found.wrong && step.on !== undefined && !this.view?.items.has(step.on)) { const e = await this.#redrawn(this.view?.past.get(step.on)); if (e && (!step.name || !target({ ...step, on: this.#no(e) }, this.view).wrong)) found = { el: e } }
    // A day that the open calendar does not show is in another month of it.
    if (found.missing && CLICKS.has(step.do) && !more.sought) { const day = dayOf(step.name); if (day && (await this.#months()).length) return this.#day(day, step.name, ctx, vow({ risky: step.risky, text: step.name })) }
    const limit = Math.min(Math.max(step.within ?? 5, 0), 60) * 1000
    const fronts = async () => ((await this.#page(OVERLAYS)) ?? []).filter(o => !o.cookie).map(o => o.text || 'A pop-up'); let looked = 0, before = null, came = null, last = null, since = Date.now(), combed = false
    for (let end = Date.now() + limit; found.missing && Date.now() < end; await wait(90)) {
      const n = await onward(ctx); if (n === null) return late(); end += n
      // During a long wait something else may come up in front. Claude hears of it at once, not when the wait is over.
      if (step.within > 5 && Date.now() - looked > 400) { looked = Date.now(); const now = await fronts(); before ??= now; const o = now.find(t => !before.includes(t)); if (o && o === came) return { ok: false, message: `“${clip(o, 120)}” came up in front meanwhile. If it is in the way, deal with it first, then repeat this step.` }; came = o }
      const r = await this.#read(); if (r.dialog) return { ok: false, message: `The page shows a message: ${clip(r.dialog.message, 200)}. Answer it with a dialog step first.` }
      found = aim(step, this.view); if (this.view.url !== at.url && !this.approved.has(siteOf(this.view.url))) return { ok: false, message: 'The page moved to another site. Look at it before going on.' }
      if (!found.missing) break
      const w = await this.#written(step.name, ['click', 'type', 'set', 'choose'].includes(step.do) ? 'press' : 'any'); if (w) { found = w; break }
      const now = r.shown.join('¦'); if (now !== last) { last = now; since = Date.now() }
      // A program that asks for the same name before every step, for a pop-up that seldom comes, does not wait for it in full each time.
      if (ctx.vain?.has(step.name) && step.within === undefined && Date.now() - since >= 300 && !this.driver.going(this.tab) && !await this.#page(BUSY)) break
      if (step.within > 5 || Date.now() - since < 500 || this.driver.going(this.tab) || await this.#page(BUSY)) continue
      // Perhaps it is only further down in a list that holds just the rows in view. A person would scroll there.
      if (!combed && !more.sought && step.name && CLICKS.has(step.do) && await this.#page(MORE)) { combed = true; if (await this.#seek(step.name, ctx)) return this.#step(step, ctx, { ...more, sought: true }) }
      // On a page that stands still nothing will come any more. But what a press or a new page brings can take seconds, and many
      // pages show no sign of it that could be read.
      if (step.within === undefined && Date.now() - (this.did ?? 0) > 5000) break
    }
    if (step.name && ctx.vain) if (!found.missing) ctx.vain.delete(step.name); else if (Date.now() - since >= 300 && !this.driver.going(this.tab)) ctx.vain.add(step.name)
    if (found.wrong || found.missing) {
      const list = found.missing && await this.#page(MORE)
      return { ok: false, message: (found.wrong ?? found.missing) + (step.within > 5 && found.missing ? ` It did not come within ${step.within} s.` : '') + (list ? ` The list ${list.name ? `“${clip(list.name, 60)}” ` : ''}on this page holds more than it shows: a scroll step with until finds words in it.` : '') }
    }
    let el = found.el ?? null, label = labelOf(el), spot = null, drop = null, under = null, one = null; const loose = found.loose ?? null, need = 'Name the control, or give x and y from the latest picture.'
    // Writing into something that is no field by itself: it is pressed first, by the same rules as every press, and what then has the focus gets the text.
    if (!el && WRITES.has(step.do) && (loose || pointed(step))) {
      const r = await this.#step({ do: loose ? 'click' : 'click_at', name: step.name, x: step.x, y: step.y, ...vow(step)(), with: [] }, ctx, { loose }); if (!r.ok) return r
      return this.#step({ do: step.do, text: step.text, with: [] }, ctx, {})
    }
    // Without a field, what is meant is the list or the calendar that is open.
    if (step.do === 'choose' && !el && !loose && !pointed(step)) { const day = dayOf(step.text); return day && (await this.#months()).length ? this.#day(day, step.text, ctx, vow(step)) : this.#option({ ...step, open: true }, ctx, null) }
    if (step.do === 'choose' && !el) return this.#option(step, ctx, loose)
    if (!el && (['click', 'click_at', 'double_click', 'right_click', 'hover', 'drag'].includes(step.do) || (step.do === 'scroll' && (loose || pointed(step))))) {
      if (!loose && !pointed(step)) return { ok: false, message: need }
      spot = loose ? await this.#middle(loose) : await this.#point(step.x, step.y); if (!spot) return { ok: false, message: loose ? `“${loose.label}” is not visible.` : this.#astray() }
      // The points are from the picture before these steps. If pressing something has taken the map somewhere else since, they mean nothing there.
      const stood = loose ? null : this.stood; if (stood) { this.stood = null; const box = await this.#page(DRAWING); if (box && shifted(stood.was, await this.#calm(), box)) { this.unseen = true; return { ok: false, message: `The picture has moved since “${clip(stood.by, 50)}” was pressed, so that point is somewhere else now. Take it from the new picture.` } } }
      under = await this.#under(spot); label = clip(under.label); if (!loose) this.drew = true
      if (loose) { if (!await this.#holds(loose.node, under.node)) return { ok: false, message: `Something on the page is covering “${loose.label}”. Look for a pop-up or banner.` }; if (!label.toLowerCase().includes(loose.label.toLowerCase())) label = clip(label ? `${loose.label}: ${label}` : loose.label) }
      if (more.expect !== undefined && !still(more.expect, label, 10)) return { ok: false, message: `Something else is at this place now${label ? `: “${label}”` : ''}. Look before going on.` }
      this.hit = label
    }
    const again = () => loose ? this.#middle(loose) : this.#point(step.x, step.y)
    if (step.do === 'drag') {
      if (step.path) for (const [i, p] of step.path.entries()) if (!await this.#point(...p)) return { ok: false, message: `Point ${i + 1} of the path is outside the visible page.` }
      const point = Number.isFinite(step.x2) && Number.isFinite(step.y2); let goal = step.to ? target({ name: step.to }, this.view) : null
      if (goal && !goal.el) { const w = await this.#written(step.to, 'any'); if (w) goal = w; else if (point) goal = null; else return { ok: false, message: goal.wrong ?? goal.missing } }
      if (!goal && !point) return { ok: false, message: 'Say where to drop it: a name or a point [x, y] in to, or a path.' }
      drop = goal?.el ? { el: goal.el, label: labelOf(goal.el), find: () => this.#middle(goal.el) } : { find: () => goal ? this.#middle(goal.loose) : this.#point(step.x2, step.y2) }
      const b = await drop.find(); if (!b) return { ok: false, message: goal ? 'The place to drop it is not visible.' : this.#astray() }
      if (!drop.el) { drop.under = (await this.#under(b)).label; drop.label = clip(goal?.loose.label || drop.under) }
      // Letting go on the control where the drag began presses it, so then it counts as a press.
      const a = spot ?? await this.#middle(el), id = a && (await this.#cdp('Runtime.evaluate', { expression: `${BOTH(CONTROL)}(${a.x},${a.y},${b.x},${b.y})` })).result?.objectId, node = id && (await this.#cdp('DOM.describeNode', { objectId: id })).node?.backendNodeId
      if (node) { const f = await this.#on({ node }, FACTS); if (f && f.type !== 'range') one = { ...await this.#under(b), node } }
    }
    // A control can be off for a moment, while it works or until a form is filled in.
    if (el && [...CLICKS, 'type', 'set', 'choose'].includes(step.do)) for (let first = probe, end = Date.now() + Math.max(2500, step.within ? limit : 0); ; await wait(25)) {
      const off = await this.#off(el, first); first = null; if (!off) break
      const n = await onward(ctx); if (n === null) return late(); end += n
      if (Date.now() > end) return { ok: false, message: `“${label || step.on}” is disabled.` }
    }

    // What the page says about this control, read just before using it.
    // Keys go to what has the focus, whichever control the step names. So does text without a name.
    const bare = WRITES.has(step.do) && !el, focused = step.do === 'key' || bare
    const learn = async () => focused ? await this.#page(`(${FACTS}).call(${FOCUSED})`) : one ? this.#on(one, FACTS) : under?.node ? this.#on(under, FACTS) : el ? this.#on(el, FACTS) : null
    let facts = await learn() ?? {}; const t0 = this.view?.at ?? Date.now()
    if (el && !focused && facts.gone !== false) { const e = await this.#redrawn(el); if (!e) return step.name && step.on === undefined && !more.again ? this.#step(step, ctx, { ...more, again: true }) : { ok: false, message: `“${label || step.on}” is no longer on the page. Look again.` }; el = e; probe = null; facts = await learn() ?? {} }
    if (focused && !facts.tag) return { ok: false, message: 'It is not clear where this key would go. Look at the page again.' }
    // A field to write in often gets the focus a moment after the press that made it.
    const drawing = () => facts.grid || (/^(BODY|HTML|CANVAS)$/.test(facts.tag) && this.pressed === 'CANVAS')
    if (bare) for (const end = Date.now() + 500; !facts.edit && !facts.frame && Date.now() < end; await wait(40)) { if (!ctx.still()) return late(); if (drawing() && Date.now() > end - 250) break; facts = await learn() ?? {} }
    // Whatever leads to it, a point, a key or a name: the check itself is what counts here, not the page around it.
    if (!['scroll', 'hover'].includes(step.do) && !(step.do === 'key' && /^(?:tab|esc|escape)$/i.test(step.keys?.at(-1) ?? '')) && (robotFrame(facts.frame) || robotName(label, el?.role ?? under?.role) || robotName(one?.label, one?.role) || robotName(facts.focus?.label))) return { ok: false, message: REFUSED }
    if (['type', 'set', 'choose', 'key'].includes(step.do)) {
      const secret = privateField({ ...facts, label: `${focused ? '' : label} ${facts.called ?? ''}` }), typing = step.do !== 'key' || step.keys?.at(-1)?.length === 1
      if (secret && typing) return { ok: false, message: `That is ${secret}. Ask the user to fill it in themselves in ${this.own ? 'their Chrome window' : 'the Claudius browser window'}.` }
    }
    if (bare && !facts.edit && !facts.frame && (!drawing() || facts.focus)) return { ok: false, message: 'Nothing here has the cursor to type in. Give the name of the field, or press it first.' }
    // Each kind of control is set in its own way: a list by its option, a slider or a date by its value, and what is no field by pressing it.
    const own = facts.tag === 'INPUT' && VALUED.test(facts.type)
    if (el && WRITES.has(step.do) && facts.tag === 'SELECT') step = { ...step, do: 'choose' }
    if (el && WRITES.has(step.do) && !facts.edit && !own && el.role !== 'slider') {
      if (['checkbox', 'radio', 'switch'].includes(el.role)) return { ok: false, message: `“${label}” is a ${el.role}. Press it with click.` }
      if (facts.fixed) return { ok: false, message: `“${label}” cannot be written in. It may be chosen in another way: press it first.` }
      if (['combobox', 'listbox'].includes(el.role) || dayOf(step.text)) return this.#option(step, ctx, null, el)
      const r = await this.#step({ do: 'click', name: label || undefined, on: this.#no(el), ...vow(step)(), with: [] }, ctx, {}); if (!r.ok) return r
      const t = await this.#step({ do: step.do, text: step.text, with: [] }, ctx, {}); return t.ok || !/Nothing here has the cursor/.test(t.message) ? t : { ok: false, message: `“${label || step.on}” is a ${el.role}, and there is nothing to type in.` }
    }
    if (step.do === 'choose' && facts.tag !== 'SELECT') return this.#option(step, ctx, null, el)
    const last1 = String(step.keys?.at(-1) ?? ''), enter = step.do === 'key' && /^(return|enter)$/i.test(last1), submitLabel = clip(facts.submitLabel, 60)
    const focus = facts.focus && (enter ? !facts.focus.tick : true) ? { ...facts.focus, label: clip(facts.focus.label, 80), shown: clip(facts.focus.shown, 80) } : null        // Return does not tick a box, the space bar does
    // A plain OK is about the pop-up it is in, not about everything else on the page.
    const box = el?.front !== undefined ? this.view?.over?.[el.front] : null
    const lines = [...this.view?.seen ?? []], page = this.own ? lines.join(' ').slice(0, 20000) : '', seen = { page, ...(box?.text ? { text: box.text, dialog: true } : { text: lines.filter(l => /dialog|alert|button/.test(l)).join(' ').slice(0, 4000), dialog: false }) }
    // A part of another site can only be seen as a picture, and may hold the button that pays. So in the person's own Chrome a
    // press in it needs a pressed yes: once for as long as the page is open, and every time where it may be about paying.
    const frame = facts.frame ?? (under?.frame ? { src: '' } : null), moves = ['scroll', 'hover'].includes(step.do), till = !!frame && mayPay(Object.values(frame).join(' '), frame.src, page), pays = till && this.own && !moves, from = frame && (siteOf(frame.src) ?? 'another site'), part = `${at.loader}|${from}`
    // What a field in there asks for cannot be read, so nothing is written where it may be a card or a password.
    if (bare && frame && (till || /log-?in|sign-?in|auth|account|password/i.test(Object.values(frame).join(' ')))) return { ok: false, message: `That field belongs to ${from}, and Claudius cannot check what it asks for. Ask the user to fill it in themselves.` }
    const inside = frame && this.own && !moves && (pays || bare || step.do === 'drag' || CLICKS.has(step.do) || presses(step)); let blind = null
    if (inside) { if (pays || !this.embeds.has(part)) blind = `${step.do === 'key' ? `Press ${step.keys.join(' + ')}` : step.do === 'drag' ? 'Drag something' : bare ? 'Type something' : 'Press something'} inside the embedded part of ${this.site}` }
    else if (frame && !this.embeds.has(this.site)) {
      const a = await this.ask({ kind: 'app', title: `Let Claudius use the embedded part of ${this.site}?`, detail: 'It comes from another site, such as a game or a map, so Claudius can only see it as a picture and cannot check what each button does.' })
      if (a !== 'yes') return { ok: false, message: a === 'no' ? 'The user does not want you to use the embedded part.' : 'The user said something new or stopped. Read it before going on.' }
      this.embeds.add(this.site)
    }
    // What is judged: a press, whichever button and however often, is a press. With alt held, a link is saved to the disk.
    const saves = step.with?.includes('alt') && facts.href, judged = one ? clip(one.label) : label, control = one ?? under
    const asIf = one || (CLICKS.has(step.do) && step.do !== 'right_click') ? { ...step, do: 'click' } : step.do === 'drag' ? { ...step, dropOn: drop.label } : step
    const about = { kind: at.dialog?.kind, message: at.dialog?.message, role: one ? one.role : el?.role ?? control?.role, url: facts.download || saves ? 'x.zip' : (!one && el?.url) || control?.url || facts.href, acts: facts.acts, hint: facts.hint, focus, submits: enter ? !!facts.post : !!(facts.post && facts.submitter), submitLabel, signedIn: this.own, free: !!this.free?.(), long: facts.long, field: facts.field, says: facts.says, shown: still(facts.shown, judged, 0) ? '' : clip(facts.shown, 80) }
    const question = blind ?? needsYesOnWeb(asIf, judged.slice(0, 80), this.site, seen, about)
    if (question) {
      const other = about.shown && !question.includes(about.shown) && step.do !== 'key' ? ` On the page it says “${about.shown}”.` : ''
      const a = await this.ask({ kind: 'step', title: `${question}?`, ...((blind || mustPress(asIf, judged.slice(0, 80), seen, about)) && { firm: true }), detail: `On ${this.site}.${blind ? ` It comes from ${from}, so Claudius sees it only as a picture and cannot check what is pressed there.${pays ? ' It may pay for something.' : ''}` : other}${step.text ? ` Text: “${clip(step.text, 140)}”` : ''}${step.do === 'dialog' ? ` It says: “${clip(at.dialog?.message, 200)}”` : ''}` })
      if (a !== 'yes') return { ok: false, message: a === 'no' ? 'The user said no to this step. Do not try it another way.' : 'The user said something new or stopped. Read it before going on.' }
    }
    if (!await ctx.ready()) return { ok: false, message: 'The user stopped this or said something new.' }
    // Seconds have gone by. The yes was for what stood there then.
    if (question) {
      const why = await this.#moved(step, { at, el, label, under, drop, facts, learn, box, t0, again, focused, one, loose }); if (why) return { ok: false, message: why }; if (blind) this.embeds.add(part)
      if (spot) { spot = await again(); if (!spot) return { ok: false, message: MOVED } }
      // Looking once more takes time as well, in a slow page seconds. A stop in that time counts.
      if (!await ctx.ready()) return { ok: false, message: 'The user stopped this or said something new.' }
    }
    this.acted = this.view ? [...this.view.seen].join('¦') : null

    const did = { click: 'Pressed', type: 'Typed in', set: 'Filled in', choose: 'Chose in' }[step.do], what = label.slice(0, 50) || el?.role, hold = { held: step.with, button: step.button }
    // The page drew itself anew in the very moment of the press: the same step once more, with every check. Never after a question.
    const redo = e => e === GONE ? question || more.again ? { ok: false, message: `“${label}” is no longer on the page. Look again.` } : this.#step(step, ctx, { ...more, again: true }) : { ok: false, message: e }
    if ([...CLICKS, 'hover'].includes(step.do)) {
      const how = step.do === 'click_at' ? 'click' : step.do, verb = { click: 'Pressed', double_click: 'Double-clicked', right_click: 'Right-clicked', hover: 'Pointed at' }[how], done = { ok: true, message: `${verb} ${what || 'a point in the picture'}` }
      this.pressed = under?.tag ?? null
      if (spot) { this.tool = null; const e = await this.#mouse(spot, how, false, hold); return e ? { ok: false, message: e } : done }
      if (this.flat && how === 'click' && !this.stood && !await this.#on(el, "function(){return this.hasAttribute('aria-pressed')||this.hasAttribute('aria-checked')||/^(radio|checkbox)$/.test(this.type||'')||this.tagName==='LABEL'}")) this.stood = await this.#before(what)
      let e = await this.#click(el, label, question ? null : probe, how, hold)
      if (e && /covering/.test(e) && how === 'click') {
        // The suggestions of the field just written in lie over it. If one of them says exactly what was typed, that is what was meant.
        const m = this.meant; this.meant = null
        if (m && !question && !more.again && m.loader === at.loader && await this.#page(OFFERS)) {
          await this.#read(); const same = [...this.view.items].filter(([, o]) => o.role === 'option' && labelOf(o).toLowerCase() === clip(m.text).toLowerCase())
          if (same.length === 1 && this.blocker && await this.#on({ node: this.blocker }, "function(){const e=this.nodeType===1?this:this.parentElement;return !!e.closest('[role=listbox]')}")) { const r = await this.#step({ do: 'click', on: same[0][0], name: labelOf(same[0][1]), with: [] }, ctx, { again: true }); if (!r.ok) return r; this.notes?.push(`“${clip(m.text, 60)}” was chosen from the list that had opened.`); return this.#step(step, ctx, { ...more, again: true }) }
        }
        e = await this.#uncover(el, label, e, ctx, hold)
      }
      // A field that lies hidden until something is typed cannot be pressed, and need not be: the cursor is in it already.
      if (e && e !== GONE && how === 'click' && facts.edit && await this.#on(el, `function(){return this===${FOCUSED}}`)) return { ok: true, message: `The cursor is in ${what}` }
      if (!e) this.tool = how === 'click' && labelOf(el) ? { el, loader: this.view?.loader } : null
      return e ? redo(e) : done
    }
    if (step.do === 'scroll') return this.#scroll(step, ctx, spot ?? (el ? await this.#middle(el) : null), under)
    if (step.do === 'drag') {
      // Many drawing programs go back to their arrow after one shape, and a second drag would push the first shape around. The tool
      // that these steps chose is meant for all their drags, so it is chosen again, by the same rules as every press.
      const tool = spot && !question ? this.tool : null
      if (tool && tool.loader === this.view?.loader) {
        let is = await this.#on(tool.el, CHOSEN); if (is === null) { const e = await this.#redrawn(tool.el); if (e) { tool.el = e; is = await this.#on(e, CHOSEN) } }
        if (is) tool.on = true
        else if (tool.on && is === false && !more.again) { const r = await this.#step({ do: 'click', on: this.#no(tool.el), name: labelOf(tool.el), with: [] }, ctx, { again: true }); if (!r.ok) return r; this.notes?.push(`The page lets go of “${labelOf(tool.el)}” after each shape, so it was chosen again for the next one.`); return this.#step(step, ctx, { ...more, again: true }) }
      }
      let a = spot ?? await this.#middle(el), b = await drop.find(); if (el && drop.el) a = await this.#middle(el, false)
      if (!a || !b) return { ok: false, message: 'One end of the drag is not visible. Scroll so that both are.' }
      const web = !step.path && !step.with.length && !hold.button && await this.#on(el ?? under, DROP, [b.x, b.y])          // things made for drag and drop on web pages
      this.pressed = under?.tag ?? null
      if (!web) { const points = step.path ? await Promise.all(step.path.map(p => this.#point(...p))) : null; if (points?.some(p => !p)) return { ok: false, message: MOVED }; const e = await this.#stroke(a, b, points?.map(p => [p.x, p.y]), !!step.smooth, hold, ctx); if (e) return { ok: false, message: e } }
      return { ok: true, message: step.path ? `Drew a line through ${step.path.length} points` : `Dragged ${what || 'it'}${drop.label ? ` to ${drop.label.slice(0, 40)}` : ''}` }
    }
    if (['type', 'set', 'choose'].includes(step.do) && el && this.org && this.shows?.()) { await this.#show(await this.#middle(el), 'type'); if (!await ctx.ready()) return late() }
    if (WRITES.has(step.do)) {
      const text = String(step.text ?? '')
      if (own) return this.#value(el, facts.type, text, what)
      if (el && el.role === 'slider' && !facts.edit) return this.#slide(el, text, what, ctx)
      if (el && !(await this.#cdp('DOM.focus', { backendNodeId: el.node })).ok) { const e = await this.#click(el, label); if (e) return redo(e) }
      // Rows and columns, as a table is copied: each part goes into a cell of its own.
      if ((/\t/.test(text) && (!facts.long || facts.cell)) || (/\n/.test(text.trimEnd()) && facts.cell === 2)) return this.#cells(text, ctx, facts)
      if (!el && !facts.edit && !frame) { this.drew = true; return this.#letters(text, ctx) }
      if (step.do === 'set' && !(facts.cell && facts.empty)) await this.#cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 4, commands: ['selectAll'] })
      const r = step.do === 'set' && !text ? await this.#press(['backspace']) : await this.#cdp('Input.insertText', { text })
      if (!r.ok) return { ok: false, message: clip(r.text, 300) }
      if (facts.cell === 2) this.drew = true
      const read = 'function(){return this.isContentEditable?this.innerText:this.value}', has = el ? await this.#on(el, read) : await this.#page(`(${read}).call(${FOCUSED})`)
      const all = s => s.replace(/\s/g, ''), core = s => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(), fits = f => step.do === 'set' ? f(has) === f(text) : f(has).includes(f(text))
      const good = typeof has !== 'string' || fits(all) || (core(text) && fits(core))        // a field may put its own marks between the numbers of a phone
      if (good && el?.role === 'combobox') { this.kept?.push({ el, what, text }); this.typed = { at: Date.now(), loader: at.loader }; this.meant = { text, loader: at.loader } }
      return good ? { ok: true, message: `${did} ${what || 'the field with the cursor'}` } : { ok: false, message: `The field shows ${JSON.stringify(clip(has, 80))} instead of what was typed.` }
    }
    if (step.do === 'choose') {
      const got = await this.#on(el, PICK, [String(step.text ?? '')])
      return got && got !== '\u0000' ? { ok: true, message: `Chose ${clip(got, 40)}` } : { ok: false, message: got ? `The option “${clip(step.text, 60)}” is switched off.` : `There is no option called “${clip(step.text, 60)}”.` }
    }
    if (step.do === 'key' && (step.ms > 0 || step.times > 1)) {
      const times = Math.min(Math.max(step.times ?? 1, 1), 100); let n = 0
      for (; n < times && ctx.still(); n++) {
        // The key that presses a button may have moved on to the next one, and nobody was asked about that.
        if (n && presses(step)) { const f = await learn() ?? {}; if (f.focus?.label !== facts.focus?.label || !!f.focus !== !!facts.focus) return { ok: false, message: `Stopped after ${n} of ${times}: ${f.focus?.label ? `“${clip(f.focus.label, 60)}”` : 'something else'} has the cursor now.` } }
        const r = await this.#press(step.keys ?? [], Math.min(step.ms ?? 0, 10000), ctx.still); if (!r.ok) return { ok: false, message: clip(r.text, 300) } }
      return n < times ? { ok: false, message: `Stopped after ${n} of ${times}.` } : { ok: true, message: `Pressed ${step.keys.join(' + ')}${times > 1 ? ` ${times} times` : ''}` }
    }
    if (step.do === 'key') { this.tool = null; const r = await this.#press(step.keys ?? []); return r.ok ? { ok: true, message: `Pressed ${step.keys.join(' + ')}` } : { ok: false, message: clip(r.text, 300) } }
    if (step.do === 'back') {
      const h = await this.#cdp('Page.getNavigationHistory'), e = h.entries?.[h.currentIndex - 1]
      if (!e || !siteOf(e.url)) return { ok: false, message: 'There is no earlier page.' }
      const r = await this.#cdp('Page.navigateToHistoryEntry', { entryId: e.id }); return r.ok ? { ok: true, message: 'Went back' } : { ok: false, message: clip(r.text, 200) }
    }
    if (step.do === 'dialog') { const r = await this.#cdp('Page.handleJavaScriptDialog', { accept: !!step.accept, ...(step.accept && step.text !== undefined && { promptText: String(step.text) }) }); return r.ok ? { ok: true, message: step.accept ? 'Said OK to the message' : 'Dismissed the message' } : { ok: false, message: 'There is no message to answer.' } }
    return { ok: false, message: `Unknown step: ${step.do}` }
  }

  // The same press several times. Each one is a step of its own with every check, because after the third “Next” the button may say “Send”.
  async #repeat({ times, ...step }, ctx) {
    const n = Math.min(Math.round(times), 50); let expect
    for (let i = 0; i < n; i++) { const r = await this.#step(step, ctx, expect === undefined ? {} : { expect }); if (!r.ok) return i ? { ok: false, message: `After ${i} of ${n} times: ${r.message}` } : r; expect ??= this.hit; this.did = Date.now(); if (i === n - 1) return { ok: true, message: `${r.message}, ${n} times` } }
  }

  // Chooses from a list that the page made itself: opens it, writes into it if that is how it works, and presses the option.
  async #option(step, ctx, loose, el = null) {
    const want = clip(step.text, 120), low = s => clip(s, 120).toLowerCase(), node = loose?.node ?? el?.node; if (!want) return { ok: false, message: 'Say which option, in text.' }
    const choices = () => [...this.view.items].filter(([, e]) => CHOICES.has(e.role) && labelOf(e)), one = f => { const l = choices().filter(([, e]) => f(low(labelOf(e)))); return l.length === 1 ? l[0] : null }, hit = () => one(t => t === low(want)) ?? one(t => t.startsWith(low(want)))
    const owed = vow(step), press = ([n, e]) => this.#step({ do: 'click', on: n, name: labelOf(e), ...owed(), with: [] }, ctx, {}), took = r => r.ok ? { ok: true, message: `Chose ${want}` } : r
    const day = dayOf(want); if (day) { const r = await this.#date(day, want, step, ctx, loose, el, owed); if (r) return r }
    await this.#read(); let h = hit(), w = h ? null : await this.#written(want, 'press')
    if (w?.loose && node && (w.loose.node === node || await this.#holds(node, w.loose.node))) return { ok: true, message: `It is on ${want} already` }
    if (!h && !w && step.open) { const l = choices().map(([, e]) => labelOf(e)); return { ok: false, message: l.length ? `There is no option called “${want}”. There is: ${l.slice(0, 12).join(' / ')}.` : 'Say which field.' } }
    if (!h && !w) {
      const r = await this.#step({ do: pointed(step) && !loose && !el ? 'click_at' : 'click', x: step.x, y: step.y, ...(el ? { on: this.#no(el), name: labelOf(el) || undefined } : {}), ...owed(), with: [] }, ctx, { loose }); if (!r.ok) return r
      for (let t0 = Date.now(), typed = false; ; await wait(60)) {
        const n = await onward(ctx); if (n === null) return { ok: false, message: CUT }; t0 += n
        await this.#read(); h = hit(); if (!h) w = await this.#written(want, 'press'); if (h || (w && w.loose?.node !== node)) break
        if (!typed && Date.now() - t0 > 400 && !choices().length && (await this.#page(`(${FACTS}).call(${FOCUSED})`))?.edit) { typed = true; t0 = Date.now(); const r = await this.#step({ do: 'set', text: want, with: [] }, ctx, {}); if (!r.ok) return r }
        if (Date.now() - t0 > 2500) { const l = choices().map(([, e]) => labelOf(e)); return { ok: false, message: `There is no option called “${want}”.${l.length ? ` There is: ${l.slice(0, 12).join(' / ')}.` : ' Look at what opened.'}` } }
      }
    }
    return took(h ? await press(h) : w.el ? await press([this.#no(w.el), w.el]) : await this.#step({ do: 'click', ...owed(), with: [] }, ctx, { loose: w.loose }))
  }

  // Which months does a calendar on the page show?
  async #months() { return await this.#page(`${CALENDAR}('heads')`) ?? [] }
  // Opens the calendar of a field and picks a day in it. Gives null if no calendar comes up, so that it is tried as an option of a list.
  async #date(day, want, step, ctx, loose, el, owed) {
    // Pressing a field whose calendar is open closes it in many pages. Then it is pressed once more.
    if (loose || el || pointed(step)) for (let i = 0; i < 2 && !(i && (await this.#months()).length); i++) {
      const e = i && el ? await this.#redrawn(el) : el; if (el && !e) return null
      const r = await this.#step({ do: pointed(step) && !loose && !e ? 'click_at' : 'click', x: step.x, y: step.y, ...(e ? { on: this.#no(e), name: labelOf(e) || undefined } : {}), ...owed(), with: [] }, ctx, { loose }); if (!r.ok) return r
      for (const end = Date.now() + (i ? 1500 : 600); Date.now() < end; await wait(50)) { if (!ctx.still() && await onward(ctx) === null) return { ok: false, message: CUT }; if (Date.now() > end - (i ? 1450 : 520) && (await this.#months()).length) break }
      if (!i && !(await this.#months()).length && await this.#page(OFFERS)) return null
    }
    return (await this.#months()).length ? this.#day(day, want, ctx, owed) : null
  }
  // Turns an open calendar to the right month, whatever it shows now, and presses the day. Every press is a step with all its checks.
  async #day([y, m, d], want, ctx, owed) {
    const no = (...a) => `${CALENDAR}(${a.map(x => JSON.stringify(x)).join()})`, at = l => l.map(([y, m]) => y * 12 + m), goal = y * 12 + m; let way = 1
    const press = async (code, last) => {
      const id = (await this.#cdp('Runtime.evaluate', { expression: code })).result?.objectId, node = id && (await this.#cdp('DOM.describeNode', { objectId: id })).node?.backendNodeId; if (!node) return null
      await this.#read(); const e = [...this.view.items.values()].find(e => e.node === node); if (e?.enabled === false) return { ok: false, message: `“${clip(want, 40)}” cannot be chosen in this calendar.` }
      const look = () => this.#on({ node }, TAKEN).catch(() => null), was = last && await look(), r = await this.#step({ do: 'click', ...(e && { on: this.#no(e), name: labelOf(e) || undefined }), ...owed(), with: [] }, ctx, { again: true, ...(!e && { loose: { node, label: '' } }) })
      if (!r.ok || !was || was.own) return r
      // A calendar that takes a day shows it: in its field, on the day, or by closing.
      for (const end = Date.now() + 1500; Date.now() < end; await wait(40)) { const now = await look(); if (!now || now.looks !== was.looks || this.driver.going(this.tab)) return r }
      return { ok: false, message: `“${clip(want, 40)}” was pressed in the calendar, but nothing on the page shows that it was taken. Look at a picture.` }
    }
    for (let i = 0; i < 40; i++) {
      if (!ctx.still() && await onward(ctx) === null) return { ok: false, message: CUT }
      const l = await this.#months(), a = at(l), shown = l.map(([y, m]) => `${m}/${y}`).join(' and '); if (!a.length) return { ok: false, message: 'The calendar closed. Look at the page.' }
      if (a.includes(goal)) { const r = await press(no('day', y, m, d), true); return !r ? { ok: false, message: `“${clip(want, 40)}” cannot be made out for certain in this calendar. Find it in a picture and use click_at.` } : r.ok ? { ok: true, message: `Chose ${clip(want, 40)}` } : r }
      const to = goal > Math.max(...a) ? 1 : -1, r = await press(no('turn', to * way)); if (!r) return { ok: false, message: `The calendar shows ${shown} (month/year), and its button to ${to > 0 ? 'later' : 'earlier'} months has no clear name. Find it in a picture and use click_at.` }; if (!r.ok) return r
      let b = a; for (const end = Date.now() + 1200; Date.now() < end && String(b) === String(a); await wait(25)) { const n = at(await this.#months()); if (n.length) b = n }
      if (String(b) === String(a)) return { ok: false, message: `The calendar does not go ${to > 0 ? 'later' : 'earlier'} than ${shown} (month/year).` }
      if (Math.sign(b[0] - a[0]) !== to) { if (way < 0) return { ok: false, message: 'The calendar does not turn as expected. Look at the page.' }; way = -1 }
    }
    return { ok: false, message: 'That month is too far away for this calendar.' }
  }

  // A slider, a date or a colour of the browser itself takes its value as a whole.
  async #value(el, type, text, what) {
    const want = type === 'range' ? number(text) : dated(type, text); if (type === 'range' && !Number.isFinite(want)) return { ok: false, message: 'A slider takes a number.' }
    const has = await this.#on(el, PUT, [String(want)]); if (typeof has !== 'string') return { ok: false, message: `“${what}” could not be set.` }
    if (type === 'range' ? Number(has) === want : has === want || (has && has.startsWith(want))) return { ok: true, message: `Set ${what} to ${has}` }
    return { ok: false, message: type === 'range' ? `“${what}” is at ${has} now. It does not take ${want}.` : `“${what}” did not take “${clip(text, 40)}”. It wants ${{ date: 'a date like 2027-03-31', time: 'a time like 17:30', month: 'a month like 2027-03', week: 'a week like 2027-W13', 'datetime-local': 'a date and time like 2027-03-31T17:30', color: 'a colour like #2f6fd0' }[type]}.` }
  }
  // A slider that the page made itself goes by the arrow keys, as with a keyboard.
  async #slide(el, text, what, ctx) {
    const want = number(text), at = async () => Number(await this.#on(el, "function(){return this.getAttribute('aria-valuenow')}")); if (!Number.isFinite(want)) return { ok: false, message: 'A slider takes a number.' }
    await this.#cdp('DOM.focus', { backendNodeId: el.node }); let now = await at(), keys = ['right', 'left']
    for (let i = 0; i < 400 && now !== want; i++) {
      if (!ctx.still() && await onward(ctx) === null) return { ok: false, message: CUT }
      await this.#press([now < want ? keys[0] : keys[1]]); let next = await at(); for (let k = 0; next === now && k < 6; k++) { await wait(16); next = await at() }
      if (next === now) { if (keys[0] === 'right' && !i) { keys = ['up', 'down']; continue } break }
      if ((next > want) !== (now > want) && next !== want) { now = next; break }        // it goes in steps, and this is the nearest
      now = next
    }
    return now === want ? { ok: true, message: `Set ${what} to ${now}` } : { ok: false, message: `“${what}” is at ${now} now. It could not be set to ${want}; drag it instead.` }
  }

  // Writes a table into cells. After each row it goes back to the first column and down, by keys that send nothing off.
  async #cells(text, ctx, facts) {
    const rows = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(l => l.split('\t')); if (rows.length > 1 && !facts.cell) return { ok: false, message: 'This field has no rows below it. Give one line at a time.' }
    if (rows.reduce((n, r) => n + r.length, 0) > 2000) return { ok: false, message: 'That is too much at once. Give at most 2,000 cells.' }
    const hot = async () => await this.#page(`(${FACTS}).call(${FOCUSED})`) ?? {}
    for (const [y, row] of rows.entries()) {
      for (const [x, t] of row.entries()) {
        if (!ctx.still() && await onward(ctx) === null) return { ok: false, message: CUT }
        const f = await hot(), secret = privateField({ ...f, label: f.called }); if (secret || f.frame) return { ok: false, message: `Stopped at “${clip(t, 30)}”: that is ${secret ?? 'a part of another site'}.` }
        if (t && !takes(f)) return { ok: false, message: slip(t, f) }
        if (!f.edit && !f.grid) return { ok: false, message: `Stopped at “${clip(t, 30)}”: there is no cell to write in any more.` }
        if (t) { const r = f.edit ? await this.#cdp('Input.insertText', { text: t }) : await this.#letters(t, ctx); if (!r.ok) return { ok: false, message: clip(r.text ?? r.message, 200) } }
        if (x < row.length - 1) await this.#press(['tab'])
      }
      if (facts.cell) { for (let i = 1; i < row.length; i++) await this.#press(['shift', 'tab']); const f = await hot(); if (y < rows.length - 1 && !takes(f)) return { ok: false, message: slip(rows[y + 1][0], f) }; if (takes(f)) await this.#press(['down']) }        // in a list box or on a button that key does something else
    }
    this.drew = true; return { ok: true, message: `Wrote ${rows.length > 1 ? `${rows.length} rows` : `${rows[0].length} cells`}` }
  }
  // Text for something that takes keys but has no field, such as a drawing. A line break goes the way of every Return.
  async #letters(text, ctx) {
    if (text.length > 500) return { ok: false, message: 'That is too long to type here.' }
    // Any key can move on to something else: a shortcut, or a page that goes to its next button by itself. There the space bar would
    // press it. So before each key it is looked at what has the focus, and the keys that can press go the way of every such key.
    for (const c of text.replace(/\r/g, '')) {
      if (!ctx.still() && await onward(ctx) === null) return { ok: false, message: CUT }
      const f = await this.#page(`(${FACTS}).call(${FOCUSED})`) ?? {}, secret = privateField({ ...f, label: f.called }); if (secret || f.frame) return { ok: false, message: `Stopped before “${c}”: the cursor is in ${secret ?? 'a part of another site'} now.` }
      if (!takes(f)) return { ok: false, message: slip(c, f) }
      const r = c === '\n' || c === ' ' ? await this.perform({ do: 'key', keys: [c === ' ' ? 'space' : 'return'] }, ctx) : await this.#press([c]); if (!r.ok) return { ok: false, message: r.message ?? clip(r.text, 200) }
    }
    return { ok: true, message: 'Typed it' }
  }

  // Turning the wheel. Over a point it is a real wheel, which zooms a map or moves the list that lies there. Without a point the
  // page moves, or the largest list on it, so that nothing under the pointer is zoomed by accident.
  async #scroll(step, ctx, p, under) {
    const way = step.direction ?? 'down', to = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[way]; if (!to) return { ok: false, message: 'direction is up, down, left or right.' }
    const [dx, dy] = to, many = Math.min(Math.max(Number(step.amount) || 1, 0.1), 100), id = (await this.#cdp('Runtime.evaluate', { expression: `${SCROLLER}(${p ? `${p.x},${p.y}` : 'null,null'},${dx},${dy})` })).result?.objectId, stand = () => id ? this.#of(id, STANDS) : null, s = await stand(), room = s ? dy ? s.down : s.across : 0
    if (step.until) return this.#hunt(step, ctx, id, s)
    if (!p && !s?.page && await this.#page(DRAWN)) { this.unseen = true; return { ok: false, message: 'This page is mostly a picture, so say where to scroll: x and y from the picture, or the name of the list.' } }
    const far = t => dy ? t.top : t.left, name = s?.name ? `“${s.name}”` : s?.page ? 'the page' : 'the list'
    const rest = async () => { let was = null, now = await stand(); for (let i = 0; i < 25 && (was === null || far(was) !== far(now)); i++) { await wait(40); was = now; now = await stand() } return now }
    const end = t => { const at = far(t); this.notes?.push(...(dy + dx > 0 ? at >= room - 1 : at <= 0.5) ? [`${clip(name, 60)} is at its ${dy ? dy > 0 ? 'end' : 'top' : dx > 0 ? 'right edge' : 'left edge'} now.`] : []); return { ok: true, message: `Scrolled ${way}` } }
    const stuck = { ok: false, message: s ? `Nothing moved: ${name} is already at its ${dy ? dy > 0 ? 'end' : 'top' : 'edge'}.` : 'Nothing here can be scrolled that way.' }
    if (!p && id && !step.with.length) { await this.#of(id, PUSH, [dx * many * 0.9 * s.w, dy * many * 0.9 * s.h]); const t = await rest(); return far(t) !== far(s) ? end(t) : stuck }
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport; p ??= { x: v.clientWidth / 2, y: v.clientHeight / 2 }
    await this.#page(LETGO); await this.#show(p, 'hover'); if (!await ctx.ready()) return { ok: false, message: CUT }
    const before = await this.#glance(), turn = (x, y) => this.#cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p.x, y: p.y, deltaX: x, deltaY: y, modifiers: bits(step.with) })
    return this.#holding(step.with, async () => {
      this.#cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); let r = await turn(dx * 120, dy * 120); if (!r.ok) return { ok: false, message: clip(r.text, 200) }
      // The first turn shows what the wheel does here: move something by so many points, or zoom by so many turns.
      let t = s; if (s) for (let i = 0; i < 6 && far(t) === far(s); i++) { await wait(25); t = await stand() }
      if (s && far(t) !== far(s)) { const left = Math.min(many * 0.9 * (dy ? s.h : s.w) - 120, dx + dy > 0 ? room - far(t) : far(t));        // never more than there is, or the rest would move the page around it
         for (let done = 0; done < left && ctx.still(); done += 2000) await turn(dx * Math.min(2000, left - done), dy * Math.min(2000, left - done)); return end(await rest()) }
      for (let i = 1; i < Math.min(many, 40) && ctx.still(); i++) { await wait(30); await turn(dx * 120, dy * 120) }
      this.drew = true; for (let i = 0; i < 5; i++) { await wait(60); if (changes(before, await this.#glance())) return { ok: true, message: `Turned the wheel ${way}` } }
      if (!s || step.with.length || /^(CANVAS|IFRAME)$/.test(under?.tag ?? '')) return s ? stuck : { ok: false, message: 'Nothing changed when the wheel was turned there.' }
      await this.#of(id, PUSH, [dx * many * 0.9 * s.w, dy * many * 0.9 * s.h]); t = await rest(); return far(t) !== far(s) ? end(t) : stuck
    })
  }
  // Goes through a long list until the words are there, first the way it was told, then from the other end.
  async #hunt(step, ctx, id, s) {
    const words = String(step.until).split('|').map(w => w.trim()).filter(Boolean), name = clip(step.until, 60), limit = Math.min(step.within ?? 25, 120) * 1000; if (!words.length) return { ok: false, message: 'Say in until which words to look for.' }
    if (!id) { const r = await this.#read(); return r.shown.some(l => words.some(w => l.toLowerCase().includes(w.toLowerCase()))) ? { ok: true, message: `“${name}” is here` } : { ok: false, message: `“${name}” is not on this page, and nothing here can be scrolled.` } }
    let state = null; this.emit('doing', `Looking for “${clip(step.until, 40)}”`)
    for (let end = Date.now() + limit; ;) {
      const n = await onward(ctx); if (n === null) return { ok: false, message: CUT }; end += n
      state = await this.#of(id, HUNT, [words, step.direction === 'up', 250, state]); if (!state) return { ok: false, message: 'The list is no longer on the page. Look again.' }
      if (state.found !== undefined) { this.notes?.push(`Found: “${clip(state.found, 160)}”. It is in view now.`); this.did = Date.now(); return { ok: true, message: `Found ${name}` } }
      if (state.over) return { ok: false, message: `“${name}” is not in ${s?.name ? `“${s.name}”` : s?.page ? 'this page' : 'this list'}, looked at from one end to the other.${state.lines ? ` Its last lines are: ${clip(state.lines, 160)}` : ''}` }
      if (Date.now() > end) return { ok: false, message: `“${name}” did not come within ${Math.round(limit / 1000)} s. The list is longer than that: go on with the same step, or search on the page if it has a search field.` }
    }
  }

  // The same for a control that a step names, for a moment only. If it is not there either, the list goes back to where it was.
  async #seek(name, ctx) {
    const words = String(name).split('|').map(w => w.trim()).filter(Boolean), id = (await this.#cdp('Runtime.evaluate', { expression: LONG })).result?.objectId, s = id && await this.#of(id, STANDS); if (!s) return false
    for (let end = Date.now() + 3000, state = null; Date.now() < end;) { const n = await onward(ctx); if (n === null) return false; end += n; state = await this.#of(id, HUNT, [words, false, 250, state]); if (!state || state.over) break; if (state.found !== undefined) { await this.#read(); this.did = Date.now(); return true } }
    await this.#of(id, 'function(t){this.scrollTo({top:t,behavior:"instant"})}', [s.top]); return false
  }

  // One stroke with the button held down: straight, or through many points. Gives what went wrong, or null.
  async #stroke(a, b, points, smooth, { held = [], button = 'left' } = {}, ctx = this.ctx) {
    await this.#show(a, 'drag'); if (!await ctx.ready()) return CUT; await this.#drawn()
    const down = { button, buttons: { left: 1, right: 2, middle: 4 }[button], modifiers: bits(held) }, line = points ? way(points, { smooth }) : null
    return this.#holding(held, async () => {
      this.#cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y, modifiers: down.modifiers })
      const r = await this.#cdp('Input.dispatchMouseEvent', { ...down, type: 'mousePressed', x: a.x, y: a.y, clickCount: 1 }); if (!r.ok && !r.dialog) return clip(r.text, 300)
      let at = a, cut = false; const move = p => this.#cdp('Input.dispatchMouseEvent', { ...down, type: 'mouseMoved', x: (at = p).x, y: p.y })
      if (!line) {
        // The pointer on the screen moves along with the mouse, not after it.
        const took = this.pointer?.pull ?? 100, t0 = Date.now(), N = 14, sent = []; if (this.org) this.pointer?.glide(this.org.x + b.x, this.org.y + b.y, took, 'drag')
        for (let i = 1; i <= N && !(cut = !ctx.still()); i++) { sent.push(move({ x: a.x + (b.x - a.x) * i / N, y: a.y + (b.y - a.y) * i / N })); const left = t0 + took * i / N - Date.now(); if (left > 1) await wait(left) }          // Chrome answers each one only with its next picture, so they are not waited for one by one
        await Promise.all(sent)
      } else for (let i = 1; i < line.length && !(cut = !ctx.still()); i++) {
        if (this.org && i % 8 === 1) { const p = line[Math.min(i + 7, line.length - 1)]; this.pointer?.glide(this.org.x + p[0], this.org.y + p[1], 60, 'drag') }
        // A page may put moves that come in one picture together into one, and then a curve gets corners. So every few are waited for.
        const m = move({ x: line[i][0], y: line[i][1] }); if (i % 2 === 0 || i === line.length - 1) await m
      }
      await this.#cdp('Input.dispatchMouseEvent', { ...down, type: 'mouseReleased', ...at, buttons: 0, clickCount: 1 }); return cut ? CUT : null
    })
  }
  // Keys that are held down while something else is done. They are let go whatever happens.
  async #holding(held, work) {
    const list = held ?? []; let mods = 0
    try { for (const k of list) { mods |= BITS[k]; await this.#cdp('Input.dispatchKeyEvent', { ...HOLD[k], type: 'rawKeyDown', modifiers: mods }) } return await work() }
    finally { for (const k of [...list].reverse()) { mods &= ~BITS[k]; await this.#cdp('Input.dispatchKeyEvent', { ...HOLD[k], type: 'keyUp', modifiers: mods }) } }
  }

  // The words on something that is no control as far as the page's code says. If it is one after all, only without a name, that is given.
  async #written(name, how) {
    for (const q of String(name ?? '').split('|').map(t => t.trim()).filter(Boolean).slice(0, 5)) {
      const id = (await this.#cdp('Runtime.evaluate', { expression: `${WRITTEN}(${JSON.stringify(q)},${JSON.stringify(how)})` })).result?.objectId; let node = id && (await this.#cdp('DOM.describeNode', { objectId: id })).node?.backendNodeId
      // Once the list of a box is open, the words beside it stand beside more than one thing. It is still the box it was before.
      const key = q.toLowerCase(), was = this.boxes?.loader === this.view?.loader ? this.boxes : this.boxes = { loader: this.view?.loader }; if (node) was[key] = node; else if (was[key] && await this.#on({ node: was[key] }, 'function(){const r=this.getBoundingClientRect();return this.isConnected&&r.width>1&&r.height>1}')) node = was[key]; if (!node) continue
      const el = [...this.view?.items.values() ?? []].find(e => e.node === node); return el ? { el } : { loose: { node, label: clip(q) } }
    }
    return null
  }
  // Pages often draw a part anew after every press. The control of the same kind and name is the same one if the words of its row
  // are the same too, wherever that row is now: a new one may have come on top. A number in them may count up while it stays in
  // its place. Where nothing tells one from another it is not guessed, and for something that deletes or sends not even if it is alone.
  async #redrawn(old) {
    if (!old?.label) return null
    const bare = e => e.row.replace(/\d+/g, '#'), only = (l, same) => { const m = l.filter(same); return m.length === 1 ? m[0] : null }
    for (let i = 0; i < 4; i++) {
      await this.#read(); const l = [...this.view.items.values()].filter(e => e.role === old.role && labelOf(e) === labelOf(old))
      if (old.of === 1 && l.length === 1 && (old.row ? bare(l[0]) === bare(old) && (l[0].row === old.row || !risky(labelOf(old))) : !l[0].row && !risky(labelOf(old)))) return l[0]
      if (old.of > 1 && old.row && old.alone) { const e = only(l, e => e.row === old.row) ?? (l.length === old.of && old.plain && !risky(labelOf(old)) && l[old.nth] && bare(l[old.nth]) === bare(old) && only(l, e => bare(e) === bare(old))); if (e) return e }
      await wait(60)
    }
    return null
  }
  #no(el) { return [...this.view.items].find(([, e]) => e === el || e.node === el.node)?.[0] }
  #astray() { if (this.shot && this.shot.loader === this.view?.loader) return 'That point is outside the visible page.'; this.unseen = true; return 'Points come from the latest picture of this page. Here is one: take the points from it.' }
  #of(id, code, args = []) { return this.#cdp('Runtime.callFunctionOn', { objectId: id, functionDeclaration: code, arguments: args.map(value => ({ value })), returnByValue: true, awaitPromise: true }).then(r => r.result?.value) }
  async #holds(outer, inner) {
    if (outer === inner) return true
    const [a, b] = (await Promise.all([outer, inner].map(backendNodeId => this.#cdp('DOM.resolveNode', { backendNodeId })))).map(r => r.object?.objectId); if (!a || !b) return false
    return !!(await this.#cdp('Runtime.callFunctionOn', { objectId: a, returnByValue: true, arguments: [{ objectId: b }], functionDeclaration: `function(b){const up=${UP};for(let n=b;n;n=up(n))if(n===this)return true;return false}` })).result?.value
  }
  // A small picture only for comparing: did anything change at all?
  async #glance() {
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport; if (!v) return null; this.dots ??= (await this.#page('devicePixelRatio')) || 1
    const r = await this.#cdp('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: v.pageX, y: v.pageY, width: v.clientWidth, height: v.clientHeight, scale: Math.min(1, 400 / v.clientWidth) / this.dots } }); return r.data ? png(Buffer.from(r.data, 'base64')) : null
  }
  // The picture before a press, to see later whether the press has moved it. A drawing that moves all the time, such as the wind on
  // a map or a game, shows nothing by that, and then there is none.
  async #before(by) {
    let a = this.first; this.first = null; if (!a) { const was = await this.#glance(); a = { at: Date.now(), was } }
    const box = await this.#page(DRAWING); await wait(Math.max(0, a.at + 80 - Date.now())); const was = await this.#glance(), c = box && changes(a.was, was); return c && c.w * c.h > box[2] * box[3] * .25 ? null : { was, by }
  }
  // The same once nothing moves any more, for a map that is still gliding.
  async #calm(limit = 900) { let now = await this.#glance(); for (const end = Date.now() + limit; Date.now() < end;) { await wait(50); const next = await this.#glance(); if (!changes(now, next)) return next; now = next } return now }

  // Is what the person said yes to still what would be pressed? Gives the reason if not.
  async #moved(step, { at, el, label, under, drop, facts, learn, box, t0, again, focused }) {
    // A clock on the button may have gone on by the time that has passed, and a link may carry a new time or token.
    const now = await this.#where(), same = (was, is) => still(clip(was), clip(is), (Date.now() - t0) / 1000)
    if (step.do === 'dialog') return now.dialog?.message === at.dialog?.message ? null : MOVED
    if (now.dialog || now.loader !== at.loader || siteOf(now.url) !== siteOf(at.url) || blockedSite(now.url, this.ownPort, this.own)) return MOVED
    if (under) { const p = await again(), u = p && await this.#under(p); if (!u || !same(under.label, u.label) || !sameLink(under.url, u.url)) return MOVED; Object.assign(under, u) }
    if (drop && !drop.el) { const p = await drop.find(); if (!p || !same(drop.under, (await this.#under(p)).label)) return MOVED }
    if (el && !focused) { const n = (await this.#cdp('Accessibility.getPartialAXTree', { backendNodeId: el.node, fetchRelatives: false })).nodes, name = n?.find(n => n.backendDOMNodeId === el.node)?.name?.value ?? n?.[0]?.name?.value; if (!n?.length || !same(label, name)) return MOVED }
    // What it does must be the same as well: where a link leads, which form it sends off, what has the focus.
    const key = focused, fixed = f => JSON.stringify([f.tag, f.type, f.post, f.submitter, f.download, f.acts, !!f.focus, key && f.name, f.frame && [siteOf(f.frame.src), f.frame.name]]), f = await learn().catch(() => null) ?? {}
    if (fixed(f) !== fixed(facts) || !sameLink(facts.href, f.href) || !same(facts.submitLabel, f.submitLabel) || !same(facts.shown, f.shown) || (key && (!same(facts.focus?.label, f.focus?.label) || !same(facts.focus?.shown, f.focus?.shown) || !sameLink(facts.focus?.url, f.focus?.url)))) return MOVED
    // The question on the page may ask something else by now. Its clock may go on.
    if (box?.text) { const t = ((await this.#page(OVERLAYS)) ?? [])[el.front]?.text; if (t && !still(box.text, t, 0, true)) return MOVED }
    return null
  }

  // Something lies on top. It may only be passing, or be a cookie notice. Otherwise Claude is told what it is.
  async #uncover(el, label, why, ctx, hold) {
    for (let i = 0; i < 4; i++) { if (await onward(ctx) === null) return CUT; await wait(120); const e = await this.#click(el, label, null, 'click', hold); if (!e || !/covering/.test(e)) return e }
    await this.#read(); const over = await this.#overlays(this.view.items); if (await this.#cookies(over, ctx.still)) return this.#click(el, label, null, 'click', hold)
    if (over.length) return `“${clip(over[0].text, 120)}” is in front of “${label}”. Deal with that first: popup says what can be pressed in it.`
    // Not a pop-up in the middle, but a small notice or a menu. What is it, and what can be pressed in it?
    const at = this.blocker && (await this.#cdp('DOM.resolveNode', { backendNodeId: this.blocker })).object?.objectId; if (!at) return why
    const box = (await this.#cdp('Runtime.callFunctionOn', { objectId: at, functionDeclaration: "function(){let n=this.nodeType===1?this:this.parentElement,b=n;for(;n&&n!==document.body&&n!==document.documentElement;n=n.parentElement||n.getRootNode().host)if(['fixed','sticky','absolute'].includes(getComputedStyle(n).position)&&n.innerText)b=n;return b}" })).result?.objectId; if (!box) return why
    const text = clip((await this.#cdp('Runtime.callFunctionOn', { objectId: box, functionDeclaration: 'function(){return this.innerText||""}', returnByValue: true })).result?.value, 120), ids = new Set(), add = n => { if (!n) return; ids.add(n.backendNodeId); for (const c of [...n.children ?? [], ...n.shadowRoots ?? [], n.contentDocument]) add(c) }; add((await this.#cdp('DOM.describeNode', { objectId: box, depth: -1, pierce: true })).node)
    const press = [...this.view.items].filter(([, e]) => ids.has(e.node) && PRESS.has(e.role)).slice(0, 10).map(([n, e]) => `${n} ${labelOf(e) ? `“${clip(labelOf(e), 40)}”` : `(${e.role} without a name)`}`)
    return text || press.length ? `${text ? `“${text}”` : 'Something'} is in front of “${label}”.${press.length ? ` In it: ${press.join(', ')}.` : ''} Close it or press Escape first.` : why
  }

  // Waiting. For words: until they are there. For a time: until then, or until the page has changed and stands still.
  async #pause(step, ctx) {
    const old = new Set(this.acted?.split('¦')), words = String(step.until ?? '').toLowerCase().split('|').map(w => w.trim()).filter(Boolean), t0 = Date.now(), took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`
    let end = t0 + (words.length ? Math.min(step.within ?? (step.ms ? step.ms / 1000 : 10), 120) * 1000 : Math.min(step.ms ?? 1000, 15000)), before = this.acted; let last = null, since = t0
    while (Date.now() < end) {
      const n = await onward(ctx); if (n === null) return { ok: false, message: 'The user stopped this or said something new.' }; end += n
      if (words.length || before !== null) {
        const r = await this.#read(); if (r.dialog) return { ok: true, message: 'A message came up' }
        if (this.approved.has(siteOf(r.url))) {
          if (words.length) { const l = r.shown.filter(l => words.some(w => l.toLowerCase().includes(w))); if (l.some(l => !old.has(l)) || (l.length && Date.now() - t0 > 1500)) return { ok: true, message: `It came after ${took()}` } }
          else { const now = r.shown.join('¦'); if (now !== last) { last = now; since = Date.now() } else if (now !== before && Date.now() - since > 450) return { ok: true, message: `Waited ${took()}, until it stood still` } }
        }
      }
      await wait(Math.min(90, Math.max(0, end - Date.now())))
    }
    return words.length ? { ok: false, message: `“${clip(step.until, 60)}” did not appear within ${took()}.` } : { ok: true, message: 'Waited' }
  }

  // Something the person said to press, done at once and without Claude. Null when there is nothing it could mean here.
  async quick(kind, { name = '', still = () => true, say = () => {} } = {}) {
    if (!this.driver.joined || !this.tab) return null
    const at = await this.#where(), ctx = { still, ready: async () => still() }
    if (at.dialog) { if (kind !== 'dismiss') return null; const r = await this.perform({ do: 'dialog', accept: false }, ctx); return r.ok ? { did: 'Closed the message.' } : null }
    if (!siteOf(at.url) || blockedSite(at.url, this.ownPort, this.own) || !this.approved.has(siteOf(at.url))) return null
    const list = () => [...this.view.items].filter(([, e]) => PRESS.has(e.role)).map(([n, e]) => ({ n, label: labelOf(e), role: e.role, node: e.node, enabled: e.enabled })), press = e => this.perform({ do: 'click', on: e.n, ...(e.label && { name: e.label }) }, ctx)
    if (kind === 'skip') {
      let done = 0, told = false
      for (const end = Date.now() + 60000; still() && Date.now() < end; await wait(100)) {
        await this.#read(); const on = await this.#page(ADVERT_ON), e = best(list(), on ? SKIP : SKIP_AD)
        if (e && e.enabled !== false) { const r = await press(e); if (r.ok) { done++; await wait(500); continue } }
        if (!on) return done ? { did: done > 1 ? 'Skipped the adverts.' : 'Skipped the advert.' } : told ? { did: 'The advert is over.' } : null
        if (!told && !done) { told = true; say('Skipping it as soon as the button comes') }
      }
      return done ? { did: 'Skipped the advert.' } : null
    }
    await this.#read(); const over = await this.#overlays(this.view.items)
    if (kind === 'dismiss') {
      const o = over[0]; if (!o) return null
      const free = o.press.filter(e => e.enabled !== false), gone = async () => { for (let i = 0; i < 8; i++) { await wait(90); if (!((await this.#page(OVERLAYS)) ?? []).some(x => x.text === o.text)) return true } return false }, done = { did: o.cookie ? 'Turned down the optional cookies.' : 'Closed it.' }
      let e = o.cookie ? best(free, DECLINE) ?? best(free, CLOSE.slice(0, 1)) : closer(free, o.text)
      if (!e && !o.cookie) for (const x of free.filter(x => !x.label)) { const b = await this.#box(x.node); if (b && b.w < 60 && b.h < 60) { e = x; break } }        // a small button without a name is its cross
      if (e && (await press(e)).ok && await gone()) return done
      if (o.cookie) return null
      await this.#press(['escape']); return await gone() ? done : null
    }
    if (kind === 'press') { const t = target({ name }, this.view); if (!t.el || !PRESS.has(t.el.role)) return null; const n = [...this.view.items].find(([, e]) => e === t.el)?.[0], r = await press({ n, label: labelOf(t.el) }); return r.ok ? { did: `${r.message}.` } : null }
    return null
  }

  #press(keys, hold = 0, still = () => true) {
    const mods = { alt: 1, option: 1, ctrl: 2, control: 2, cmd: 4, command: 4, meta: 4, shift: 8 }, low = keys.map(k => String(k).toLowerCase()); keys = [...keys.slice(0, -1), NAMED[low.at(-1)] ?? keys.at(-1)]; const main = NAMED[low.at(-1)] ?? low.at(-1), mark = MARKS[main]
    const modifiers = low.slice(0, -1).reduce((m, k) => m | (mods[k] ?? 0), 0), [key, code, text] = KEYS[main] ?? [keys.at(-1), mark?.[1] ?? String(keys.at(-1)).toUpperCase().charCodeAt(0), modifiers & 6 ? undefined : keys.at(-1)]
    if (!KEYS[main] && String(keys.at(-1)).length !== 1) return Promise.resolve({ ok: false, text: `Unknown key: ${keys.at(-1)}` })
    const base = { key, code: key === ' ' ? 'Space' : KEYS[main] ? key : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : mark?.[0], windowsVirtualKeyCode: code, modifiers }
    const commands = modifiers & 4 && main === 'a' ? ['selectAll'] : undefined
    const down = Date.now()
    return this.#cdp('Input.dispatchKeyEvent', { ...base, type: text ? 'keyDown' : 'rawKeyDown', ...(text && { text }), ...(commands && { commands }) }).then(async r => { while (Date.now() < down + hold - 40 && still()) await wait(15); await this.#cdp('Input.dispatchKeyEvent', { ...base, type: 'keyUp' }); return r })
  }

  // A real mouse click, after checking that the control still has the same name
  // and that nothing is lying on top of it.
  async #click(el, label, probe = null, how = 'click', hold = {}) {
    const name = probe?.ok ? probe : await this.#cdp('Accessibility.getPartialAXTree', { backendNodeId: el.node, fetchRelatives: false })
    if (!name.nodes?.length) return GONE
    const now = clip(name.nodes.find(n => n.backendDOMNodeId === el.node)?.name?.value ?? name.nodes[0].name?.value)
    if (label && !now && !await this.#on(el, 'function(){return this.isConnected}')) return GONE
    if (!still(label, now, (Date.now() - (this.view?.at ?? Date.now())) / 1000)) return `That control now says “${now}” instead of “${label}”. Look again.`
    const small = how === 'click' && ['checkbox', 'radio', 'switch', 'option'].includes(el.role), forced = () => this.#on(el, 'function(){this.click();return true}').then(ok => ok ? null : `“${label}” could not be pressed.`)
    const mine = async id => {
      if (id === el.node || el.inside?.has(id)) return true
      if (el.inside) return false
      const { node } = await this.#cdp('DOM.describeNode', { backendNodeId: el.node, depth: -1, pierce: true }), inside = el.inside = new Set()
      const add = n => { if (!n) return; inside.add(n.backendNodeId); for (const c of [...n.children ?? [], ...n.shadowRoots ?? [], ...n.pseudoElements ?? []]) add(c) }; add(node)        // an icon is often drawn by the style sheet, as ::before
      return inside.has(id)
    }
    // How the thing on top belongs to it. in: a part of it, also in page components. around: what it sits in, so a press there
    // reaches what a person would press too. same: part of the same box, so nothing foreign lies over it.
    const kin = async id => {
      const [o, m] = (await Promise.all([id, el.node].map(backendNodeId => this.#cdp('DOM.resolveNode', { backendNodeId })))).map(r => r.object?.objectId); if (!o || !m) return null
      return (await this.#cdp('Runtime.callFunctionOn', { objectId: o, returnByValue: true, arguments: [{ objectId: m }], functionDeclaration: `function(c){
        const up=n=>n.assignedSlot||n.parentElement||(n.getRootNode()||{}).host,area=e=>{const r=e.getBoundingClientRect();return r.width*r.height},h=this.nodeType===1?this:this.parentElement;if(!h)return null
        const holds=(a,b)=>{for(let n=b;n;n=up(n))if(n===a)return true;return false}
        if(holds(c,h))return 'in';if(h!==document.body&&h!==document.documentElement&&holds(h,c))return area(c)>area(h)*.2?'around':null
        for(let n=h;n&&n!==document.body&&n!==document.documentElement;n=up(n))if(['fixed','sticky','absolute'].includes(getComputedStyle(n).position)||+getComputedStyle(n).zIndex>0){if(holds(n,c))return 'same';if(getComputedStyle(n).position!=='relative'&&area(n)>area(c)*1.6)return null}
        return null}` })).result?.value ?? null
    }
    // Where it is, and what lies on top there. Positions count from the visible
    // part of the page, but the check for what is on top counts from its very top.
    let p, clear = false, covered = false, own = false
    const find = async () => {
    clear = false
    if (this.scroll?.loader !== this.view?.loader) this.scroll = { loader: this.view?.loader, x: 0, y: 0 }
    for (let i = 0; i < 4 && !clear; i++) {
      if (i) {
        const m = (await this.#cdp('Page.getLayoutMetrics')).cssLayoutViewport
        if (m) this.scroll = { loader: this.view?.loader, x: m.pageX, y: m.pageY, w: m.clientWidth, h: m.clientHeight }
      }
      const { quads } = await this.#cdp('DOM.getContentQuads', { backendNodeId: el.node }), q = quads?.find(q => Math.abs(q[4] - q[0]) > 1 && Math.abs(q[5] - q[1]) > 1)
      if (!q) break
      p = { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4 }; covered = false
      if (p.x < 0 || p.y < 0 || p.x > (this.scroll.w ?? 1e5) || p.y > (this.scroll.h ?? 1e5)) { await this.#cdp('DOM.scrollIntoViewIfNeeded', { backendNodeId: el.node }); if (i > 1) await wait(120); continue }
      const hit = await this.#cdp('DOM.getNodeForLocation', { x: Math.round(p.x + this.scroll.x), y: Math.round(p.y + this.scroll.y) })
      if (hit.backendNodeId) {
        clear = await mine(hit.backendNodeId); if (!clear) { const k = await kin(hit.backendNodeId); clear = k === 'in' || k === 'around'; own = k === 'same' } covered = !clear; this.blocker = covered ? hit.backendNodeId : null
        // It may only be under a bar that stays in place at the edge of the page. In the middle it is free of that.
        if (covered && i === 1) { await this.#on(el, "function(){this.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})}"); await wait(30) }
      }
    }
    }
    await find()
    // The pointer goes there first. The page may have moved meanwhile, so look once more.
    if (clear && this.org && this.shows?.()) { await this.#show(p, how); if (this.ctx && !await this.ctx.ready()) return CUT; await find() }
    if (!clear) return (small || (own && how === 'click')) && !hold.held?.length && !hold.button ? forced() : covered ? `Something on the page is covering “${label}”. Look for a pop-up or banner.` : `“${label}” is not visible.`
    return this.#mouse(p, how, true, hold)
  }

  // Chrome drops clicks on a page that it has not drawn yet, without a word. So the first press on a new page waits for that.
  async #drawn() { if (this.drawn !== this.view?.loader) { await this.#page(`(async()=>{const w=n=>new Promise(r=>setTimeout(r,n));for(let i=0;i<50&&!performance.getEntriesByType('paint').length;i++)await w(12);await new Promise(r=>{requestAnimationFrame(()=>requestAnimationFrame(r));setTimeout(r,150)})})()`); this.drawn = this.view?.loader } }
  async #mouse(p, how, shown = false, { held = [], button } = {}) {
    if (!shown) { await this.#show(p, how); if (this.ctx && !await this.ctx.ready()) return CUT }
    await this.#drawn(); const which = how === 'right_click' ? 'right' : button ?? 'left', at = { x: p.x, y: p.y, modifiers: bits(held) }
    if (how === 'hover') { const r = await this.#holding(held, () => this.#cdp('Input.dispatchMouseEvent', { ...at, type: 'mouseMoved' })); return r.ok ? null : clip(r.text, 300) }
    return this.#holding(held, async () => {
      if (!shown) this.#cdp('Input.dispatchMouseEvent', { ...at, type: 'mouseMoved' })        // a drawing program often only knows where the mouse is from its moves
      for (let n = 1; n <= (how === 'double_click' ? 2 : 1); n++) {
        const mouse = { ...at, button: which, clickCount: n }, r = await this.#cdp('Input.dispatchMouseEvent', { ...mouse, buttons: { left: 1, right: 2, middle: 4 }[which], type: 'mousePressed' })
        if (!r.ok && !r.dialog) return clip(r.text, 300)
        await this.#cdp('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' })
      }
      return null
    })
  }
  // The title of a page that is open here, by its address or by its YouTube number.
  async titled(same) { try { return (await this.#tabs()).find(t => String(t.url).split('#')[0] === same || (/(^|\.)youtu/.test(new URL(t.url).hostname) && t.url.includes(same)))?.title ?? '' } catch { return '' } }
  // Moves the pointer on the screen there, so the person can follow along.
  async #show(p, press) { await this.placing; if (this.org && p) await this.pointer?.go(this.org.x + p.x, this.org.y + p.y, press) }
  // Brings the window into view at the start of a task, and only then: after that the person may cover it.
  async #reveal() {
    if (!this.fresh || !this.shows?.()) return
    this.fresh = false; const spot = await this.driver.place(this.tab); if (!spot) return
    if (!spot.showing) { await this.driver.show(this.tab); this.emit('raised') }
    if (await this.covered(this.pid, spot.window, true)) { await this.driver.call('bring_to_front', { pid: this.pid, window_id: spot.window.window_id }); this.emit('raised'); await wait(150) }
  }

  // From a point in the latest picture to the same point on the page now, even if it was scrolled since.
  async #point(x, y) {
    if (!this.shot || this.shot.loader !== this.view?.loader) return null
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport, p = { x: x * this.shot.ratio + this.shot.sx - v.pageX, y: y * this.shot.ratio + this.shot.sy - v.pageY }
    return p.x < 0 || p.y < 0 || p.x > v.clientWidth || p.y > v.clientHeight ? null : p
  }
  // The middle of something, brought into view first if it is not.
  async #middle(el, into = true) {
    const [b, m] = await Promise.all([this.#box(el.node), this.#cdp('Page.getLayoutMetrics')]), v = m.cssVisualViewport; if (!b || !v) return null
    const p = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; if (p.x >= 0 && p.y >= 0 && p.x <= v.clientWidth && p.y <= v.clientHeight) return p
    if (!into) return null; await this.#cdp('DOM.scrollIntoViewIfNeeded', { backendNodeId: el.node }); return this.#middle(el, false)
  }
  // The control at a point, so that pressing a point follows the same rules as pressing a name. Many pages make buttons out of
  // plain boxes. There the words count that belong to the same hand pointer, or else the short text right at the point.
  async #under(p) {
    const v = (await this.#cdp('Page.getLayoutMetrics')).cssVisualViewport, hit = await this.#cdp('DOM.getNodeForLocation', { x: Math.round(p.x + v.pageX), y: Math.round(p.y + v.pageY) })
    if (!hit.backendNodeId) return {}
    return { node: hit.backendNodeId, ...await this.#on({ node: hit.backendNodeId }, `function(){const e=this.nodeType===1?this:this.parentElement;if(!e)return{};const up=${UP};let c=e;while(c&&!(c.matches&&c.matches('${CONTROL}')))c=up(c)
      const line=n=>String(n.innerText||'').replace(/\\s+/g,' ').trim(),frame=/^(IFRAME|FRAME|EMBED|OBJECT)$/.test(e.tagName)
      if(!c&&!frame&&!e.isContentEditable){let words=line(e).length<=40&&!e.childElementCount?line(e):'',hand=false;for(let n=e;n&&n!==document.body&&n!==document.documentElement;n=up(n)){if(getComputedStyle(n).cursor!=='pointer')break;hand=true;const t=line(n);if(t.length>120)break;words=t||words}return{tag:e.tagName,frame,label:words,role:words||hand?'button':'',url:''}}
      return{tag:e.tagName,frame:/^(IFRAME|FRAME|EMBED|OBJECT)$/.test(e.tagName),label:c?(${NAME})(c)||(line(e).length<=40?line(e):''):'',role:c?c.tagName==='A'?'link':/^(TEXTAREA|SELECT)$/.test(c.tagName)||(c.tagName==='INPUT'&&!/^(button|submit|reset|image|checkbox|radio)$/.test(c.type))?'textbox':'button':'',url:c&&typeof c.href==='string'?c.href:''}}`) }
  }

  close() { this.files.close(); return this.driver.call('end_session') }
}
