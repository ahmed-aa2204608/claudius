// A program as Claude wrote it for the practice game in test/game.mjs. Its board and edges are filled in by the test.
const g = grid(BOX,4,4,START,[2,4]);
const T = {};
function line(a){ // a: 4 exponents
  const k=a[0]|a[1]<<5|a[2]<<10|a[3]<<15; let r=T[k]; if(r) return r;
  const t=a.filter(v=>v), o=[];
  for(let i=0;i<t.length;i++){ if(t[i]===t[i+1]){o.push(t[i]+1);i++;} else o.push(t[i]); }
  while(o.length<4)o.push(0);
  let empty=0,merges=0,prev=0,c=0,l=0,rt=0,sum=0;
  for(const v of a){ sum+=Math.pow(v,3.5); if(!v){empty++;continue;} if(prev===v)c++; else if(c){merges+=1+c;c=0;} prev=v; }
  if(c)merges+=1+c;
  for(let i=1;i<4;i++){const p=Math.pow(a[i-1],4),q=Math.pow(a[i],4); if(a[i-1]>a[i]) l+=p-q; else rt+=q-p;}
  return T[k]={o, changed:o.some((v,i)=>v!==a[i]), h:200000+270*empty+700*merges-47*Math.min(l,rt)-11*sum};
}
const L={left:[[0,1,2,3],[4,5,6,7],[8,9,10,11],[12,13,14,15]],right:[[3,2,1,0],[7,6,5,4],[11,10,9,8],[15,14,13,12]],up:[[0,4,8,12],[1,5,9,13],[2,6,10,14],[3,7,11,15]],down:[[12,8,4,0],[13,9,5,1],[14,10,6,2],[15,11,7,3]]};
function play(s,m){ const n=s.slice(); let ch=false; for(const ix of L[m]){const r=line([s[ix[0]],s[ix[1]],s[ix[2]],s[ix[3]]]); if(r.changed){ch=true; for(let i=0;i<4;i++)n[ix[i]]=r.o[i];}} return ch?n:null; }
function chance(s){ const e=[]; for(let i=0;i<16;i++) if(!s[i]) e.push(i); const out=[]; for(const i of e){const a=s.slice();a[i]=1;out.push([0.9/e.length,a]); if(e.length<6){const b=s.slice();b[i]=2;out.push([0.1/e.length,b]);}else out[out.length-1][0]=1/e.length;} return out; }
function score(s){ let t=0; for(const set of [L.left,L.up]) for(const ix of set) t+=line([s[ix[0]],s[ix[1]],s[ix[2]],s[ix[3]]]).h; return t; }
let b = await g.look(), n=0, fails=0, last=0;
while(true){
  const s=b.flat().map(v=>v?Math.log2(v):0);
  const empties=s.filter(v=>!v).length;
  const m=best(s,{moves:()=>['up','left','right','down'],play,chance,score,id:x=>x.join(','),ms: empties<5?120:45});
  if(!m) return {over:true,board:b,moves:n};
  const exp=play(s,m); const should=[0,1,2,3].map(r=>exp.slice(r*4,r*4+4).map(v=>v?2**v:0));
  await key(m);
  b=await g.look(should,1); n++;
  if(b.flat().some(v=>v===null)) return {unknown:true,board:b,should,moves:n};
  if(JSON.stringify(b.flat().map(v=>v?Math.log2(v):0))===JSON.stringify(s)) { if(++fails>5) return {stuck:true,board:b,moves:n}; await wait(500);} else fails=0;
  const mx=Math.max(...b.flat()); if(mx>last){last=mx; if(mx>=128) say('Reached '+mx);}
}