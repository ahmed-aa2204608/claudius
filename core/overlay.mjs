// What lies in front of a web page: questions, cookie notices, offers, bubbles. It is found the way a person sees it:
// by looking which things cover the page, not by what the page calls them.
const FIND = `(which=>{
  const W=innerWidth,H=innerHeight,up=e=>e.parentElement||(e.getRootNode()instanceof ShadowRoot?e.getRootNode().host:null),all=document.getElementsByTagName('*').length
  const deep=(x,y)=>{let e=document.elementFromPoint(x,y);for(let i=0;i<8&&e&&e.shadowRoot;i++){const n=e.shadowRoot.elementFromPoint(x,y);if(!n||n===e)break;e=n}return e}
  const NAMED='dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]',COOKIE=/cookie|consent|your privacy|we value your|gdpr/i
  const said=e=>{let t='';const go=(n,d)=>{if(t.length>600||d>40)return;if(n.nodeType===3)t+=n.data+' ';else if(n.nodeType===1){if(/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(n.tagName))return;const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden')return;for(const c of n.shadowRoot?n.shadowRoot.childNodes:n.childNodes)go(c,d+1);t+=' '}};go(e,0);return t.replace(/\\s+/g,' ').trim()}
  const found=new Map(),root=e=>{let best=null,named=false;for(let n=e;n&&n!==document.body&&n!==document.documentElement;n=up(n)){const s=getComputedStyle(n),own=n.matches(NAMED)||(n.popover&&n.matches(':popover-open'));if(own||s.position==='fixed'||(s.position==='absolute'&&+s.zIndex>=100)){best=n;named=named||own}}return best&&{e:best,named}}
  const NX=7,NY=7;for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const x=(i+.5)*W/NX,y=(j+.5)*H/NY,r=root(deep(x,y));if(!r)continue;const f=found.get(r.e)||{e:r.e,named:false,n:0,mid:false,frame:null};f.named=f.named||r.named;f.n++;if(i>1&&i<5&&j>1&&j<5)f.mid=true;const h=deep(x,y);if(h&&h.tagName==='IFRAME')f.frame=h;found.set(r.e,f)}
  // Small ones can fall between the points: look at those that say what they are.
  for(const e of document.querySelectorAll(NAMED+',[popover]')){if([...found.keys()].some(k=>k===e||k.contains(e)))continue;const b=e.getBoundingClientRect();if(b.width<40||b.height<24||b.right<0||b.bottom<0||b.left>W||b.top>H)continue;const h=deep(Math.min(W-1,Math.max(0,b.x+b.width/2)),Math.min(H-1,Math.max(0,b.y+b.height/2)));let on=false;for(let n=h;n;n=up(n))if(n===e){on=true;break}if(on)found.set(e,{e,named:true,n:1,mid:Math.abs(b.x+b.width/2-W/2)<W*.2&&Math.abs(b.y+b.height/2-H/2)<H*.25,frame:h.tagName==='IFRAME'?h:null})}
  const out=[];for(const f of found.values()){
    const text=said(f.e),cookie=COOKIE.test(text)&&text.length<4000,many=f.e.getElementsByTagName('*').length;f.press=f.e.querySelector('button,a,input,[role=button],iframe')||f.e.shadowRoot||f.e.tagName.includes('-')
    if(!f.press&&!f.frame)continue
    // Drawing programs call their rows of colours dialogs too. Without a word, a picture page or a place in the middle it is a tool.
    if(!text&&!f.frame&&!f.mid)continue
    if(!f.named&&!cookie){if(many>all*.5||f.e.querySelector('main,video')||f.e.matches('nav,header,[role=navigation],[role=banner]')||(!f.mid&&f.n<9)||(f.n<4))continue}
    if(f.named&&!cookie&&many>all*.7&&f.e.querySelector('main'))continue
    out.push({e:f.e,text:text.slice(0,300),cookie,frame:!!f.frame,n:f.n})
  }
  out.sort((a,b)=>b.n-a.n);return which===undefined?out.slice(0,2).map(({e,...o})=>o):out[which]?out[which].e:null
})`
export const OVERLAYS = `${FIND}()`, OVERLAY = i => `${FIND}(${i})`

// Which button turns optional cookies down, and which one closes something. The first that fits is taken.
export const DECLINE = [/^(reject|decline|refuse|deny|disagree)( (all|optional|additional|non[- ]?essential|cookies|all cookies|optional cookies))*$/i, /^(only |use |allow |accept )?(only |just )?(strictly )?(necessary|essential|required)( cookies)?( only)?$/i, /^continue without (accepting|agreeing|consent)$/i, /^(no|no,? thank(s| you)|i do not (agree|accept|consent)|do not (accept|consent))$/i,
  /^(alle(s)? )?(cookies )?ablehnen$/i, /^(tout refuser|refuser( tout)?|continuer sans accepter)$/i, /^rechazar(las)?( todo| todas)?( las cookies)?$/i, /^rifiuta(re)?( tutt[oi])?$/i, /^(alles )?weigeren$/i, /^(rejeitar|recusar)( tud[oa]| todos)?$/i, /^رفض( الكل)?$/]
export const ABOUT_COOKIES = /cookie|consent|(your|value) privacy|personal data/i
export const CLOSE = [/^(close|dismiss|x|×|✕|✖|close (this )?(dialog|dialogue|window|pop-?up|message|banner|modal|tip|ad))$/i, /^(not now|no,? thanks?( you)?|no,? thank you|maybe later|later|remind me later|ask me later|skip( for now)?|not interested|got it|dismiss all)$/i, /^cancel$/i, /^no$/i, /^(close|dismiss) (and continue|the|this|dialog|window|pop-?up|message|banner|tip|notice|notification|advert|offer)\b(?!.*\b(account|without|sav|delet|order|project|case|ticket)).*$/i]
export const SKIP = [/^skip( ?ads?| the ad| video| advert| advertisement)?$/i]
// The button that only makes a pop-up go away. Where it asks whether to cancel something, “Cancel” and “No” could mean
// either thing, so they are left to Claude, who can read the question.
export const closer = (list, text = '') => best(list, /\bcancel(l?ing|lation)?\b(?! *$)/i.test(String(text).replace(/\bcancel\b(?=[^a-z]*$)/i, '')) && /\?/.test(text) ? CLOSE.filter(r => !r.test('Cancel') && !r.test('No')) : CLOSE)
// Where no advert is seen, only a button that says so itself. A plain “Skip” may belong to a form.
export const SKIP_AD = [/^skip (the )?(ads?|adverts?|advertisements?)$/i]
// The best match among controls: { label, enabled }.
export const best = (list, rules) => { for (const r of rules) { const e = list.find(e => r.test(e.label.replace(/[.…!]+$/, '').trim())); if (e) return e } return null }
