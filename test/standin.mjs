// A stand-in for YouTube's player, with the parts that Claudius's page uses, on a film of ours. With stall it stops giving video after a minute.
import { createReadStream, statSync } from 'node:fs'
import http from 'node:http'
const API = stall => `window.apiAt=document.currentScript.src;window.YT={Player:class{constructor(at,o){const v=this.v=document.createElement('video');v.src=new URL('/film.mp4',window.apiAt).href;v.style='width:100%;height:100%';v.muted=true;document.getElementById(at).replaceWith(v);const f=o.events,say=()=>f.onStateChange({data:this.getPlayerState()});for(const e of ['play','playing','pause','seeked','waiting','ended'])v.addEventListener(e,say);v.addEventListener('loadedmetadata',()=>f.onReady({target:this}),{once:true})}
getVideoData(){return{title:'A long film'}}getCurrentTime(){return this.v.currentTime}getDuration(){return this.v.duration}getPlayerState(){return this.stuck?3:this.v.ended?0:this.v.paused?2:this.v.seeking||this.v.readyState<3?3:1}isMuted(){return this.v.muted}getVideoLoadedFraction(){return .5}
seekTo(t){${stall ? 'if(t>60){this.stuck=true;this.v.pause();return}' : ''}this.v.currentTime=t}playVideo(){this.v.play().catch(()=>{})}pauseVideo(){this.v.pause()}mute(){this.v.muted=true}unMute(){this.v.muted=false}setVolume(){}setPlaybackRate(x){this.v.playbackRate=x}destroy(){this.v.remove()}}};window.onYouTubeIframeAPIReady()`
export async function standin(film, { stall = false, pages = {} } = {}) {
  const hits = {}
  const srv = http.createServer((q, r) => { const at = q.url.split('?')[0]; hits[at] = (hits[at] ?? 0) + 1
    if (at === '/api.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(API(stall))
    if (at === '/film.mp4') { const n = statSync(film).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''), a = m ? +m[1] : 0; r.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': n - a, 'content-range': `bytes ${a}-${n - 1}/${n}` }); return createReadStream(film, { start: a }).on('error', () => {}).pipe(r) }
    const p = pages[at] ?? (at === '/watch' ? '<!doctype html><title>A long film</title><video src="/film.mp4" autoplay muted width="800" onloadedmetadata="this.currentTime=+(location.hash.match(/t=(\\d+)/)||[])[1]||0"></video>' : null); r.writeHead(p ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(p ?? '') })
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); return { hits, base: `http://localhost:${srv.address().port}`, close: () => { srv.closeAllConnections(); srv.close() } }
}
