// Watching: pictures over time, each with its moment, and the words spoken
// where a video has captions. Nothing here can hear sound.
import { randomBytes } from 'node:crypto'
import { createReadStream, realpathSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const wait = ms => new Promise(r => setTimeout(r, ms))
export const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}` }
export function moment(v) {           // 75, "75", "1:15" or "1:02:03" in seconds
  if (v === undefined || v === null || v === '') return undefined
  const parts = String(v).trim().split(':').map(Number)
  return parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0) ? NaN : parts.reduce((a, n) => a * 60 + n, 0)
}
export const spread = (from, to, n) => { const step = (to - from) / n; return Array.from({ length: n }, (_, i) => +(from + step * (i + 0.5)).toFixed(2)) }     // the middle of each part

// Claude Code takes about 25,000 tokens in one answer and drops the pictures after that. So
// many pictures are made smaller: this is how large the longer side may be. ratio is width by height.
export const side = (n, ratio, most) => Math.floor(Math.min(most, Math.sqrt(20000 * 750 / n * Math.max(ratio, 1 / ratio))))

// Takes pictures of something that moves by itself: an app, a game, a live page.
// Pictures that look exactly like the one before are left out.
export async function sample({ seconds, pictures, ready, take, until }) {
  const t0 = Date.now(), gap = until ? 700 : Math.max(80, seconds * 1000 / pictures), images = []
  for (let n = 0; ; n++) {
    if (!await ready()) return { images, cut: true }
    const label = `after ${((Date.now() - t0) / 1000).toFixed(1)} s`, met = until ? await until() : false
    if (!until || met || Date.now() - t0 >= seconds * 1000) { const p = await take(); if (p?.error) return { images, error: p.error }; if (p && p.data !== images.at(-1)?.data) images.push({ label, ...p }) }
    if (met) return { images, met: true, took: (Date.now() - t0) / 1000 }
    if (Date.now() - t0 >= seconds * 1000 || (!until && n + 1 >= pictures)) return { images, met: false }
    await wait(Math.max(0, t0 + (n + 1) * gap - Date.now()))
  }
}

// A moment that has not loaded gives no picture: the player would still show an older one.
// These run inside the page. They find the main video, also inside custom players.
const FIND = `const all=(r,d=0,o=[])=>{for(const v of r.querySelectorAll('video'))o.push(v);if(d<4)for(const e of r.querySelectorAll('*'))if(e.shadowRoot)all(e.shadowRoot,d+1,o);return o};
const area=v=>{const r=v.getBoundingClientRect();return r.width*r.height},v=all(document).filter(v=>area(v)>6000).sort((a,b)=>area(b)-area(a))[0],sleep=ms=>new Promise(r=>setTimeout(r,ms));`
// Pauses, silences or starts what is playing on a page, and says how many players that changed.
export const PLAYERS = kind => `(()=>{const all=(r,d=0,o=[])=>{for(const v of r.querySelectorAll('video,audio'))o.push(v);if(d<4)for(const e of r.querySelectorAll('*'))if(e.shadowRoot)all(e.shadowRoot,d+1,o);return o};
const l=all(document),on=l.filter(v=>!v.paused&&!v.ended),was=window.__claudiusHeld||[],n=a=>a.length;
switch('${kind}'){case'playing':return n(on.filter(v=>!v.muted&&v.volume>0));case'halt':case'shut':window.__claudiusHeld=on;on.forEach(v=>v.pause());return n(on);case'play':{const g=was.length?was:l.filter(v=>v.currentTime>0&&!v.ended).slice(0,1);g.forEach(v=>v.play().catch(()=>{}));return n(g)}
case'mute':{const g=on.filter(v=>!v.muted);g.forEach(v=>{v.muted=true});return n(g)}case'unmute':{const g=l.filter(v=>v.muted&&(v.currentTime>0||!v.paused));g.forEach(v=>{v.muted=false});return n(g)}}return 0})()`
export const ABOUT = `(async()=>{${FIND}if(!v)return null;if(v.readyState<1){const m=v.muted;v.muted=true;v.play().catch(()=>{});for(let i=0;i<120&&v.readyState<1;i++)await sleep(50);v.pause();v.muted=m}
return{length:Number.isFinite(v.duration)?v.duration:0,at:v.currentTime,playing:!v.paused&&!v.ended,loaded:v.readyState>0,advert:!!document.querySelector('.ad-showing'),rate:v.playbackRate}})()`
export const ADVERT_ON = `!!document.querySelector('.ad-showing')`
export const ADVERT = `(async()=>{${FIND}if(v){v.muted=true;v.play().catch(()=>{})}})()`
export const FRAME = (t, width, n = 1) => `(async()=>{${FIND}if(!v)return null;v.pause();
if(Math.abs(v.currentTime-${t})>.03){const p=new Promise(r=>{v.addEventListener('seeked',()=>r(1),{once:true});setTimeout(r,5000)});if(!v.seeking||Math.abs(v.currentTime-${t})>.5)v.currentTime=${t};await p}
for(let i=0;i<20&&v.readyState<2&&v.networkState;i++)await sleep(50);
if(v.seeking||v.readyState<2)return{late:true,gone:!v.networkState||!!v.error};
const w=Math.floor(Math.min(${width},v.videoWidth||${width},Math.sqrt(${Math.round(20000 * 750 / n)}*(v.videoWidth||16)/(v.videoHeight||9)))),h=Math.round(w*(v.videoHeight||9)/(v.videoWidth||16)),c=document.createElement('canvas');c.width=w;c.height=h;
try{const x=c.getContext('2d');x.drawImage(v,0,0,w,h);const s=document.createElement('canvas');s.width=16;s.height=9;const y=s.getContext('2d');y.drawImage(c,0,0,16,9);const d=y.getImageData(0,0,16,9).data;let top=0;for(let i=0;i<d.length;i++)if(i%4<3)top=Math.max(top,d[i]);
return{at:v.currentTime,data:c.toDataURL('image/jpeg',.62).split(',')[1],black:top<6}}
catch{v.scrollIntoView({block:'center'});await sleep(150);return{at:v.currentTime,box:true}}})()`
export const AFTER = (at, muted) => `(async()=>{${FIND}if(!v)return;v.pause();v.currentTime=${at};v.muted=${!!muted}})()`
export const MUTED = `(()=>{${FIND}return!!v?.muted})()`
export const WORDS = `(async()=>{${FIND}if(!v)return[];const out=[],tracks=[...v.textTracks].filter(t=>/sub|cap/.test(t.kind)),t=tracks.find(t=>t.mode==='showing')||tracks.find(t=>/^en/.test(t.language))||tracks[0];
if(t){const was=t.mode;if(was==='disabled')t.mode='hidden';for(let i=0;i<50&&!t.cues?.length;i++)await sleep(50);for(const c of t.cues||[])out.push([c.startTime,c.endTime,String(c.text||'').replace(/<[^>]*>/g,' ')]);t.mode=was}
if(!out.length&&/(^|\\.)youtube\\.com$/.test(location.hostname)){const rows=()=>[...document.querySelectorAll('ytd-transcript-segment-renderer,transcript-segment-view-model')];
if(!rows().length){for(let i=0;i<30&&!document.querySelector('ytd-video-description-transcript-section-renderer button');i++)await sleep(100);document.querySelector('ytd-video-description-transcript-section-renderer button')?.click();for(let i=0;i<60&&!rows().length;i++)await sleep(100);if(rows().length)await sleep(150)}
for(const r of rows()){const bits=[];const w=document.createTreeWalker(r,4);while(w.nextNode()){const x=w.currentNode.textContent.trim();if(x)bits.push(x)}const s=bits.find(b=>/^\\d+(:\\d\\d){1,2}$/.test(b));if(s)out.push([s.split(':').reduce((a,n)=>a*60+ +n,0),0,bits.filter(b=>b!==s).sort((a,b)=>b.length-a.length)[0]||''])}
out.forEach((o,i)=>{o[1]=out[i+1]?out[i+1][0]:o[0]+5})}
return out.slice(0,20000)})()`

// The words said between two moments, one line each, without repeats.
export function spoken(rows, from, to, clean, limit = 9000) {
  const lines = []; let size = 0, last = ''
  for (const [a, b, text] of Array.isArray(rows) ? rows : []) {
    if (typeof a !== 'number' || b < from || a > to) continue
    const t = clean(text, 300); if (!t || t === last) continue
    last = t; size += t.length + 6; if (size > limit) { lines.push('(more was said; watch a shorter part to read it)'); break }
    lines.push(`${clock(a)} ${t}`)
  }
  return lines
}

// Shows one video file from this computer to the Claudius browser, and nothing else.
export const VIDEO_FILE = /\.(mp4|m4v|mov|webm|mkv|ogv)$/i
export class FileShow {
  #files = new Map()
  async add(file) {
    const real = realpathSync(file), size = statSync(real).size
    if (!this.server) {
      this.server = http.createServer((q, r) => this.#serve(q, r))
      await new Promise((ok, bad) => this.server.once('error', bad).listen(0, '127.0.0.1', ok)); this.server.unref()
    }
    const id = randomBytes(18).toString('hex'); this.#files.set(id, { real, size })
    return `http://127.0.0.1:${this.server.address().port}/${id}`
  }
  #serve(q, r) {
    const [, id, part] = q.url.split('/'), f = this.#files.get(id)
    if (!f || q.method !== 'GET' || q.headers.host !== `127.0.0.1:${this.server.address().port}`) return r.writeHead(404).end()
    if (!part) return r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'" })
      .end(`<!doctype html><title>${path.basename(f.real).replace(/[<&]/g, ' ')}</title><style>body{margin:0;background:#111;display:grid;place-items:center;height:100vh}video{max-width:100vw;max-height:100vh}</style><video src="/${id}/v" controls preload="auto"></video>`)
    const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ''), from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(Number(m[2]), f.size - 1) : f.size - 1
    if (from >= f.size) return r.writeHead(416).end()
    r.writeHead(m ? 206 : 200, { 'content-type': /\.(webm|mkv)$/i.test(f.real) ? 'video/webm' : /\.ogv$/i.test(f.real) ? 'video/ogg' : 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(m && { 'content-range': `bytes ${from}-${to}/${f.size}` }) })
    createReadStream(f.real, { start: from, end: to }).on('error', () => r.destroy()).pipe(r)
  }
  close() { this.server?.closeAllConnections(); this.server?.close() }
}
