/* Pictures and video, avatars, sounds, confetti and the TV screen. */
const Fun=(()=>{
const AV=['🦘','🐨','🦄','🐙','🦖','🐸','🦊','🐼','🦈','🐝','🦜','👽','🤖','👻','🍕','🚀'];
const av=n=>AV[n]||'';

/* ---------- sounds: every avatar has its own buzzer ---------- */
let ctx;const wake=()=>{try{ctx??=new(window.AudioContext||webkitAudioContext)();ctx.resume()}catch{}};
function tone(f,at=0,d=.18,type='square',v=.15,to=f){try{const t=ctx.currentTime+at,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+d)}catch{}}
const sfx={
  buzz(n){n=n>=0?n:0;const b=[330,392,440,494,523,587,659,294][n%8],k=n>>1;[()=>tone(b,0,.4,'sawtooth'),()=>{tone(b);tone(b*1.5,.14)},()=>tone(b,0,.4,'square',.15,b*2),()=>{tone(b*2,0,.09);tone(b*2,.12,.09);tone(b*2,.24,.14)},()=>tone(b*2,0,.4,'triangle',.3,b/2),()=>{tone(b);tone(b*1.26,.1);tone(b*1.5,.2,.25)},()=>{for(let i=0;i<5;i++)tone(i%2?b*1.2:b,i*.07,.07)},()=>tone(b/2,0,.5,'sawtooth',.22,b/3)][k%8]()},
  right(){[523,659,784,1047].forEach((f,i)=>tone(f,i*.08,.25,'triangle',.28))},wrong(){tone(180,0,.5,'sawtooth',.18,90)},
  tick(){tone(880,0,.07,'square',.08)},win(){[523,523,523,659,784,659,784,1047].forEach((f,i)=>tone(f,[0,.12,.24,.36,.5,.68,.8,.92][i],i===7?.8:.16,'triangle',.3))}};

/* ---------- confetti ---------- */
function confetti(n=130){
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;const c=document.createElement('canvas'),x=c.getContext('2d');c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9';document.body.append(c);const W=c.width=innerWidth,H=c.height=innerHeight,t0=performance.now();
  const p=Array.from({length:n},(_,i)=>({x:W*(i%2),y:H*.55,vx:(i%2?-1:1)*(2+Math.random()*W/75),vy:-6-Math.random()*H/62,s:6+Math.random()*8,r:Math.random()*6,c:['#e3242b','#0b7a4b','#3d8bff','#fff','#21103a','#ff7ab8'][i%6]}));
  const f=t=>{x.clearRect(0,0,W,H);for(const q of p){q.vy+=.32;q.vx*=.985;q.x+=q.vx;q.y+=q.vy;q.r+=.15;x.save();x.translate(q.x,q.y);x.rotate(q.r);x.fillStyle=q.c;x.fillRect(-q.s/2,-q.s/4,q.s,q.s/2*Math.abs(Math.cos(q.r*1.7))+1);x.restore()}if(t-t0<3600)requestAnimationFrame(f);else c.remove()};requestAnimationFrame(f);
}

/* ---------- the host's own photos and videos, kept in this browser ---------- */
const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('tb-media',1);r.onupgradeneeded=()=>r.result.createObjectStore('m');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(new Error('This browser will not store files.'))});
const tx=async(mode,f)=>{const d=await db();return new Promise((ok,no)=>{const t=d.transaction('m',mode),r=f(t.objectStore('m'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(new Error('There is not enough space to keep that file.'))})};
const get=id=>tx('readonly',s=>s.get(id)),drop=id=>tx('readwrite',s=>s.delete(id)).catch(()=>{});
async function keep(file){
  const id='m'+Math.random().toString(36).slice(2,12);let blob=file;
  if(file.type.startsWith('image/')){const u=URL.createObjectURL(file),i=new Image();i.src=u;try{await i.decode()}catch{throw new Error('That picture could not be opened. Try a JPEG or PNG.')}
    const k=Math.min(1,1280/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');c.width=i.naturalWidth*k;c.height=i.naturalHeight*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u); // redrawing also strips location data
    blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.82));await tx('readwrite',s=>s.put(blob,id));return{b:id}}
  if(file.type.startsWith('video/')||file.type.startsWith('audio/')){if(file.size>150e6)throw new Error('That file is over 150 MB. Trim it first.');await tx('readwrite',s=>s.put(blob,id));return{v:id,k:file.type.slice(0,5)}}
  throw new Error('Choose a picture, a video or a sound file.');
}
function youtube(s){ // a link, with an optional start time in it -> {y,s}
  let u;try{u=new URL(s.trim())}catch{return null}const h=u.hostname.replace(/^(www|m|music)\./,'');const id=h==='youtu.be'?u.pathname.slice(1):h==='youtube.com'?(u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1]):null;
  if(!/^[\w-]{11}$/.test(id||''))return null;const t=(u.searchParams.get('t')||u.searchParams.get('start')||'0').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)||[];return{y:id,s:(+t[1]||0)*3600+(+t[2]||0)*60+(+t[3]||0)};
}
/* ---------- the main free photo of a Wikipedia article, with its credit ---------- */
const wikis=new Map();
function wiki(title){
  if(!wikis.has(title))wikis.set(title,(async()=>{
    const api=async q=>(await fetch('https://en.wikipedia.org/w/api.php?origin=*&action=query&format=json&formatversion=2&'+q,{signal:AbortSignal.timeout?.(7000)})).json();
    const p=(await api('redirects=1&prop=pageimages&piprop=thumbnail|name&pithumbsize=960&pilicense=free&titles='+encodeURIComponent(title))).query?.pages?.[0];
    if(!p?.thumbnail||!/^https:\/\/[a-z]+\.wikimedia\.org\//.test(p.thumbnail.source))return null;let cr='Wikimedia Commons';
    try{const m=(await api('prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=Artist|LicenseShortName&titles='+encodeURIComponent('File:'+p.pageimage))).query.pages[0].imageinfo[0].extmetadata;
      cr=[new DOMParser().parseFromString(m.Artist?.value||'','text/html').body.textContent.replace(/\s+/g,' ').trim().slice(0,60),m.LicenseShortName?.value,cr].filter(Boolean).join(', ')}catch{}
    return{u:p.thumbnail.source,cr}})().catch(()=>{wikis.delete(title);return null}));
  return wikis.get(title);
}
const loaded=new Map(); // picture address -> promise that settles when it can be shown
const preload=u=>{if(!loaded.has(u))loaded.set(u,new Promise(r=>{const i=new Image();i.onload=()=>r(true);i.onerror=()=>{loaded.delete(u);r(false)};i.src=u}));return loaded.get(u)};
return{AV,av,wake,sfx,confetti,get,drop,keep,youtube,wiki,preload};
})();
if(typeof module!=='undefined')module.exports=Fun;
