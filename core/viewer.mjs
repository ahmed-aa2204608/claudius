// A page of Claudius's own that shows one YouTube video in YouTube's own player,
// opened in the browser the person uses every day. The player is made to be
// controlled, so Claudius can pause it, silence it and go to a moment at once.
// It starts without sound: Claudius looks at videos, it cannot hear them.
import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import http from 'node:http'

const wait = ms => new Promise(r => setTimeout(r, ms))
const API = 'https://www.youtube.com/iframe_api'
const PAGE = (id, video, start, api) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Claudius is watching</title><meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#0d1512;color:#f4f7f5;font:15px system-ui}body{display:grid;grid-template-rows:1fr auto}#p,iframe{width:100%;height:100%;border:0;display:block}p{margin:0;padding:10px 16px}</style>
<div><div id="p"></div></div><p id="n">Claudius is watching this without sound. It closes this page when it is done.</p>
<script>
const post=o=>fetch('/${id}/state',{method:'POST',body:JSON.stringify(o)}).catch(()=>{}),say=t=>{document.getElementById('n').textContent=t};let p,ready=false
const state=()=>{if(!ready)return;try{const d=p.getVideoData()||{};post({t:p.getCurrentTime()||0,d:p.getDuration()||0,s:p.getPlayerState(),muted:p.isMuted(),got:p.getVideoLoadedFraction()||0,title:d.title||'',hidden:document.hidden});if(d.title)document.title='Claudius is watching: '+d.title}catch{}}
window.onYouTubeIframeAPIReady=()=>{p=new YT.Player('p',{width:'100%',height:'100%',videoId:'${video}',playerVars:{autoplay:1,mute:1,playsinline:1,rel:0,start:${start},origin:location.origin},events:{onReady:()=>{ready=true;p.mute();p.playVideo();state()},onStateChange:state,onError:e=>post({err:e.data}),onAutoplayBlocked:()=>post({blocked:true})}})}
const s=document.createElement('script');s.src='${api}';s.onerror=()=>post({err:'offline'});document.head.append(s)
setInterval(state,250);document.onvisibilitychange=state
const o=new EventSource('/${id}/orders');o.onmessage=e=>{const m=JSON.parse(e.data);if(m.do==='close'){if(ready)p.destroy();ready=false;say('Claudius is done here. You can close this tab.');return window.close()}if(!ready)return
({seek:()=>p.seekTo(m.t,true),play:()=>p.playVideo(),pause:()=>p.pauseVideo(),mute:()=>{p.mute();say('The sound is off.')},unmute:()=>{p.unMute();p.setVolume(100);say('The sound is on.')},rate:()=>p.setPlaybackRate(m.x)})[m.do]?.();setTimeout(state,30)}
o.onerror=()=>say('Claudius is closed. You can close this tab.')
</script></html>`

export const tubeId = url => { try { const u = new URL(url); if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname)) return null; const id = u.searchParams.get('v') ?? (/^\/(?:shorts|embed|live)\/([\w-]+)/.exec(u.pathname)?.[1] ?? (u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : null)); return /^[\w-]{11}$/.test(id ?? '') ? id : null } catch { return null } }

export class Viewer extends EventEmitter {
  #server = null; #line = null; now = null; id = null; video = null
  constructor(api = API) { super(); this.api = api }        // tests bring a stand-in player
  get open() { return !!this.#line && !!this.now }
  get playing() { return this.open && this.now.s === 1 }

  // Gives the address to open. One video at a time.
  async show(video, start = 0) {
    this.close(); this.video = video; this.start = Math.floor(start); this.now = null; this.id = randomBytes(18).toString('hex')
    if (!this.#server) { this.#server = http.createServer((q, r) => this.#serve(q, r)); await new Promise((ok, bad) => this.#server.once('error', bad).listen(0, '127.0.0.1', ok)); this.#server.unref() }
    return `http://localhost:${this.#server.address().port}/${this.id}`
  }
  async #serve(q, r) {
    const [, id, part] = q.url.split('/')
    if (q.headers.host !== `localhost:${this.#server.address().port}` || !this.id || id !== this.id) return r.writeHead(404).end()
    if (!part && q.method === 'GET') return r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline' https://www.youtube.com https://s.ytimg.com" + (this.api === API ? '' : ` ${new URL(this.api).origin}; media-src ${new URL(this.api).origin}`) + "; frame-src https://www.youtube.com https://www.youtube-nocookie.com; connect-src 'self'; style-src 'unsafe-inline'" }).end(PAGE(id, this.video, this.start, this.api))
    if (part === 'orders') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(':\n\n'); this.#line = r; return q.on('close', () => { if (this.#line === r) { this.#line = null; this.emit('gone') } }) }
    if (part !== 'state' || q.method !== 'POST') return r.writeHead(404).end()
    let b = ''; for await (const c of q) { b += c; if (b.length > 4000) return r.writeHead(413).end() }
    r.writeHead(204).end(); if (id !== this.id) return
    try { const m = JSON.parse(b); this.now = { ...this.now, ...m, at: Date.now() }; this.emit('state', this.now) } catch {}
  }
  send(what, more = {}) { if (!this.#line) return false; this.#line.write(`data: ${JSON.stringify({ do: what, ...more })}\n\n`); return true }

  // Waits for something about the player to be true.
  async until(test, ms, ready = async () => true) { for (const end = Date.now() + ms; Date.now() < end; await wait(30)) { if (this.now && test(this.now)) return true; if (!await ready()) return false } return false }
  // Goes to a moment and waits until it is really showing.
  async go(t, ready, ms = 8000) { const sent = Date.now(); this.send('seek', { t }); if (this.now?.s !== 1) this.send('play'); return await this.until(n => n.at > sent + 60 && n.s === 1 && n.t >= t - 0.6 && n.t < t + 6 || !!n.err, ms, ready) && !this.now?.err }

  close() { this.send('close'); this.id = null; this.now = null }
  end() { this.close(); this.#server?.closeAllConnections(); this.#server?.close(); this.#server = null }
}
