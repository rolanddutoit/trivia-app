/* Spoken answers: recording, speech recognition, and working out who said it first.
   The pure functions at the top have no browser dependencies, so they can be tested in Node. */
const Voice=(()=>{
const RATE=16000,HOP=160; // 10 ms per envelope step

/* ---------- answers -> phrases to listen for ---------- */
const ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '),TENS=',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
const say=n=>n<20?ONES[n]:n<100?TENS[n/10|0]+(n%10?' '+ONES[n%10]:''):n<1000?ONES[n/100|0]+' hundred'+(n%100?' and '+say(n%100):''):n<1e6?say(n/1000|0)+' thousand'+(n%1000?(n%1000<100?' and ':' ')+say(n%1000):''):String(n);
function numbers(s){ // every common way to say the numbers in s
  const m=s.match(/\d+/);if(!m)return[s];const n=+m[0],w=[say(n)];
  if(n>100&&n<1e6)w.push(say(n).replace(/ and /g,' '));
  if(n>1000&&n<10000&&n%100>9)w.push(say(n/100|0)+' '+say(n%100));
  if(n>1000&&n<10000&&n%100&&n%100<10)w.push(say(n/100|0)+' oh '+say(n%100));
  return w.flatMap(x=>numbers(s.replace(m[0],' '+x+' ')));
}
function phrases(s){
  s=s.replace(/\b[A-Z]{2,4}\b/g,x=>[...x].join(' ')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/gi,'o').replace(/ß/g,'ss').replace(/æ/gi,'ae').toLowerCase().replace(/(\d),(?=\d{3})/g,'$1').replace(/&/g,' and ').replace(/%/g,' percent').replace(/[’`]/g,"'").replace(/[^a-z0-9' ]+/g,' ');
  return[...new Set(numbers(s).map(x=>x.replace(/\s+/g,' ').trim().replace(/^(the|a|an) (?=\w{2})/,'')).filter(Boolean))];
}
// 'Kangaroo and emu' -> two parts, both needed, any order. 'Steven Spielberg; Spielberg' -> one part, two ways to say it.
function parts(answer){
  const alts=answer.split(';').map(x=>x.trim()).filter(Boolean);if(!alts.length)return[];
  const list=alts.length===1&&!/\d,\d{3}/.test(alts[0])?alts[0].split(/\s*,\s*(?:and\s+)?|\s+(?:and|&)\s+/).filter(Boolean):[];
  return list.length>1?list.map(phrases):[[...new Set(alts.flatMap(phrases))]];
}
function find(words,ps){ // -> [part, start s, end s]
  const out=[];ps.forEach((alts,p)=>alts.forEach(ph=>{const w=ph.split(' ');for(let i=0;i+w.length<=words.length;i++){
    const run=words.slice(i,i+w.length);if(run.every((x,j)=>x.word===w[j])&&run.reduce((a,x)=>a+x.conf,0)/w.length>=.5)out.push([p,run[0].start,run.at(-1).end])}}));
  return out.sort((a,b)=>a[1]-b[1]);
}
const lev=(a,b)=>{let r=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const n=[i];for(let j=1;j<=b.length;j++)n[j]=Math.min(r[j]+1,n[j-1]+1,r[j-1]+(a[i-1]!==b[j-1]));r=n}return r[b.length]};
function near(words,ps){ // spelling-distance fallback, for answers the recogniser has no entry for
  const out=[];ps.forEach((alts,p)=>alts.forEach(ph=>{const t=ph.replace(/ /g,''),n=ph.split(' ').length;if(t.length<5)return;
    for(let i=0;i<words.length;i++)for(let k=Math.max(1,n-1);k<=n+2&&i+k<=words.length;k++){const s=words.slice(i,i+k).map(x=>x.word).join('');if(1-lev(s,t)/Math.max(s.length,t.length)>=.7)out.push([p,words[i].start,words[i+k-1].end])}}));
  return out.sort((a,b)=>a[1]-b[1]);
}

/* ---------- sound analysis ---------- */
function envelope(pcm){const n=pcm.length/HOP|0,e=new Float32Array(n);for(let i=0;i<n;i++){let s=0;for(let j=i*HOP,z=j+HOP;j<z;j++)s+=pcm[j]*pcm[j];e[i]=Math.sqrt(s/HOP)}return e}
const dB=x=>20*Math.log10(Math.max(x,1));
const pick=(a,q)=>{const s=Float32Array.from(a).sort();return s[Math.min(s.length-1,s.length*q|0)]||0};
// The host plays this at the start. Every mic hears it, which lines the recordings up better than clocks can.
function chirp(rate=RATE){const n=rate*.16|0,o=new Float32Array(n);for(let i=0;i<n;i++){const t=i/rate;o[i]=Math.sin(2*Math.PI*(1100*t+2400/.32*t*t))*Math.sin(Math.PI*i/n)**2}return o}
function findChirp(pcm,limit=RATE*1.4){
  const k=chirp(),n=Math.min(pcm.length-k.length,limit)|0;if(n<10)return null;
  const dec=2,K=[];for(let i=0;i<k.length;i+=dec)K.push(k[i]);const kk=Math.sqrt(K.reduce((a,x)=>a+x*x,0));
  const r=new Float32Array(n);let max=0;for(let i=0;i<n;i++){let s=0,e=1;for(let j=0;j<K.length;j++){const x=pcm[i+j*dec];s+=x*K[j];e+=x*x}r[i]=Math.abs(s)/(Math.sqrt(e)*kk);if(r[i]>max)max=r[i]}
  if(max<.32)return null;return r.findIndex(x=>x>=max*.75)/RATE*1000;
}
function prepare(pcm,t0){const env=envelope(pcm);return{pcm,t0,env,floor:dB(pick(env,.12)),peak:pick(env,.998)||1,chirp:findChirp(pcm),shift:0}}
function align(clips){
  const w=clips.filter(c=>c.chirp!=null).map(c=>[c,c.t0+c.chirp]);clips.forEach(c=>c.shift=0);if(w.length<2)return;
  const s=w.map(x=>x[1]).sort((a,b)=>a-b),mid=s[s.length>>1];for(const[c,t]of w)if(Math.abs(mid-t)<450)c.shift=mid-t;
}

/* ---------- the verdict ----------
   Phones in one room hear each other. How strongly phone P picks up player Q is steady through a clip, so
   estimate that, subtract it, and what is left on each phone is its own player's voice. */
const at=(c,ms)=>Math.round((ms-c.t0-c.shift)/10); // host clock -> envelope step
function isolate(clips){
  for(const c of clips){const n=c.env.length;c.bleed=[];
    for(const o of clips)if(o!==c){const d=at(o,c.t0+c.shift),e=new Float32Array(n);
      for(let i=0,tail=0;i<n;i++){let m=0;for(let k=-2;k<3;k++)m=Math.max(m,o.env[i+d+k]||0);tail=Math.max(m,tail*.82);e[i]=tail} // allow for room echo and small timing slips
      const floor=10**(o.floor/20),big=Math.max(o.peak/8,floor*6),r=[];for(let i=0;i<n;i++)if((o.env[i+d]||0)>big)r.push(c.env[i]/o.env[i+d]);
      const g=Math.min(.45*c.peak/o.peak,r.length>12?pick(r,.12):.2*c.peak/o.peak)*1.5;for(let i=0;i<n;i++)e[i]*=g;c.bleed.push({o,e})}
    c.own=Float32Array.from(c.env,(x,i)=>{let p=x*x;for(const b of c.bleed)p-=b.e[i]**2;return Math.sqrt(Math.max(0,p))})}
}
const over=(c,i)=>dB(c.own[i]||0)-c.floor;
// speech keeps going; clicks, lip smacks and bumps don't
const steady=(c,k,th)=>{if(over(c,k)<th)return false;let n=0;for(let j=0;j<7;j++)n+=over(c,k+j)>=th;return n>=5};
const power=(e,i,j)=>{let s=0;for(let k=Math.max(0,i);k<Math.min(e.length,j);k++)s+=e[k]**2;return s};
// With overlapping voices the recogniser can stretch one word across the whole clip. Then trust the sound:
// take this player's loudest moment in that span and walk out to its edges.
function settle(c,i,j){
  if(j-i<150)return[i,j];const lo=Math.max(i,0,((c.chirp??400)+200)/10|0),hi=Math.min(c.own.length,j);
  let p=0,m=0;for(let k=lo;k<hi;k++)if(over(c,k)>m&&steady(c,k,Math.max(8,over(c,k)-26))){m=over(c,k);p=k}if(m<12)return null; // nobody spoke into this phone
  const th=Math.max(8,m-26);let a=p,q=0,z=p;for(let k=p;k>lo&&q<20;k--)if(steady(c,k,th)){a=k;q=0}else q++;q=0;for(let k=p;k<c.own.length&&q<20;k++)if(over(c,k)>=th){z=k;q=0}else q++;
  return[a,z];
}
const bar=(c,i)=>Math.max(8,Math.max(...Array.from({length:45},(_,k)=>over(c,i+k)))-18);
function rise(c,i,reach,th=bar(c,i)){ // nearest step where this player's own voice comes up out of quiet
  const up=k=>{if(!steady(c,k,th))return false;for(let j=1;j<6;j++)if(over(c,k-j)>=th)return false;return true};
  for(let d=0;d<=reach;d++){if(up(i-d))return i-d;if(up(i+d))return i+d}return null}
// Word times are good to about 60 ms. The first rise of this player's voice, if near, is more exact.
function snap(c,i){
  const near=rise(c,i,9);if(near!==null)return near;const th=bar(c,i);
  if(over(c,i)<th&&over(c,i+1)<th)for(let k=i;k<i+30;k++)if(steady(c,k,th))return k; // someone else was mid-answer
  return i;
}
function verdict(by,nParts){ // by: {id:{...prepared, hits:[[part,start,end,sure]]}} -> [{id,t,end,sure,via}] earliest first, times on the host clock
  const ids=Object.keys(by),clips=ids.map(i=>by[i]),got={},direct=[];isolate(clips);
  for(const id of ids){const c=by[id],base=c.t0+c.shift;for(const[p,s,e,sure]of c.hits||[]){
    const span=settle(c,s*100|0,e*100|0);if(!span)continue;let[i,j]=span,own=id,via=false;
    const usual=pick(c.own.subarray(((c.chirp??400)+200)/10|0),.97),mine=power(c.own,i,j),all=power(c.env,i,j),long=e-s>=1.5;
    if(mine<all*.3||pick(c.own.subarray(Math.max(0,i),j),.8)<usual*.16||dB(Math.sqrt(mine/Math.max(1,j-i)))-c.floor<8){const b=c.bleed.map(b=>[power(b.e,i,j),b.o]).sort((x,y)=>y[0]-x[0])[0];if(!b)continue;own=ids[clips.indexOf(b[1])];via=true}
    else if(!long&&rise(c,i,12)===null){ // talking, but not starting here: did someone else start exactly here?
      const b=c.bleed.find(b=>power(b.e,i,j)>all*.02&&rise(b.o,at(b.o,base+i*10),8)!==null&&power(b.o.own,at(b.o,base+i*10),at(b.o,base+j*10))>power(b.o.env,at(b.o,base+i*10),at(b.o,base+j*10))*.5);if(b){own=ids[clips.indexOf(b.o)];via=true}}
    if(!via)direct.push([p,base+i*10]);const w=by[own],k=snap(w,at(w,base+i*10)),h={p,raw:base+i*10,t:w.t0+w.shift+k*10,end:base+j*10,sure:!!sure&&!long,via},g=got[own]??={},cur=g[p];
    if(!cur||cur.via&&!via||cur.via===via&&h.t<cur.t)g[p]=h;
  }}
  // an echo of an answer we already have first-hand is not a second answer
  const sound=Object.values(got).flatMap(g=>Object.entries(g).filter(([,h])=>!h.via).map(([p,h])=>[p,h.t]));
  for(const g of Object.values(got))for(const p in g)if(g[p].via&&sound.some(([q,t])=>q===p&&Math.abs(t-g[p].t)<350))delete g[p];
  // An overheard match only matters if nobody's own phone caught that answer
  for(const g of Object.values(got))for(const p in g)if(g[p].via&&direct.some(([q,t])=>q===+p&&Math.abs(t-g[p].raw)<350))delete g[p];
  return Object.entries(got).filter(([,g])=>Object.keys(g).length>=nParts).map(([id,g])=>{const v=Object.values(g);return{id,t:Math.min(...v.map(x=>x.t)),end:Math.max(...v.map(x=>x.end)),sure:v.every(x=>x.sure),via:v.some(x=>x.via)}}).sort((a,b)=>a.t-b.t);
}
function wav(pcm){const b=new DataView(new ArrayBuffer(44+pcm.length*2)),s=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));s(0,'RIFF');b.setUint32(4,36+pcm.length*2,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,RATE,true);b.setUint32(28,RATE*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);s(36,'data');b.setUint32(40,pcm.length*2,true);new Int16Array(b.buffer,44).set(pcm);return new Blob([b.buffer],{type:'audio/wav'})}
function mix(clips,from,to){const n=(to-from)/1000*RATE|0,o=new Float32Array(n);for(const c of clips){const off=Math.round((from-c.t0-c.shift)/1000*RATE),g=.8*32767/Math.max(3000,c.peak*4);for(let i=Math.max(0,-off);i<n&&i+off<c.pcm.length;i++)o[i]+=c.pcm[i+off]*g}
  return Int16Array.from(o,x=>Math.max(-32767,Math.min(32767,x)))}

/* ---------- microphone (players) ---------- */
let ctx,stream,ring=[],count=0,level=0,onlost=()=>{};
async function micOn(lost){
  micOff();onlost=lost;
  ctx=new(window.AudioContext||window.webkitAudioContext)();ctx.resume(); // must start inside the tap
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  await ctx.resume();
  const src=`registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0][0];if(c)for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===2048){this.port.postMessage(this.b.slice());this.n=0}}return true}})`;
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));await ctx.audioWorklet.addModule(url);URL.revokeObjectURL(url);
  const node=new AudioWorkletNode(ctx,'tap',{numberOfOutputs:1}),mute=ctx.createGain();mute.gain.value=0;
  ring=[];count=0;node.port.onmessage=({data})=>{count+=data.length;let p=0;for(const x of data)p=Math.max(p,Math.abs(x));level=Math.max(p,level*.8);ring.push({f:data,end:count,at:Date.now()});while(ring.length&&count-ring[0].end>ctx.sampleRate*45)ring.shift()};
  ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination);
  stream.getTracks()[0].onended=()=>{micOff();onlost()};
}
function micOff(){stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null;ctx?.close().catch(()=>{});ctx=null;ring=[];level=0}
const micLive=()=>!!stream&&stream.getTracks()[0].readyState==='live'&&ctx?.state==='running';
const wake=()=>ctx?.resume().catch(()=>{});
async function cut(from,to){ // local clock ms -> {pcm:Int16Array at 16 kHz, t0}
  if(!ring.length)return null;const sr=ctx.sampleRate,recent=ring.slice(-200);
  let zero=Infinity;for(const c of recent)zero=Math.min(zero,c.at-c.end/sr*1000); // least-delayed chunk gives the best clock
  const first=ring[0].end-ring[0].f.length,a=Math.max(first,Math.round((from-zero)/1000*sr)),b=Math.min(count,Math.round((to-zero)/1000*sr));if(b-a<sr*.3)return null;
  const raw=new Float32Array(b-a);for(const c of ring){const s=c.end-c.f.length;if(c.end<=a||s>=b)continue;const x=Math.max(a,s),y=Math.min(b,c.end);raw.set(c.f.subarray(x-s,y-s),x-a)}
  const off=new OfflineAudioContext(1,Math.ceil(raw.length/sr*RATE),RATE),buf=off.createBuffer(1,raw.length,sr);buf.copyToChannel(raw,0);const n=off.createBufferSource();n.buffer=buf;n.connect(off.destination);n.start();
  const o=(await off.startRendering()).getChannelData(0);let p=.002;for(const x of o)p=Math.max(p,Math.abs(x));const g=29000/p;
  return{pcm:Int16Array.from(o,x=>x*g),t0:zero+a/sr*1000};
}

/* ---------- speech recognition (players) ---------- */
let engine;
const load=()=>engine??=(async()=>{const at=f=>new URL('speech/'+f,document.baseURI).href,{createVoskClient}=await import(at('vosk.wasm.js'));
  return createVoskClient({modelUrl:at('model.tar.gz'),workerUrl:at('vosk.worker.js'),wasmUrl:at('vosk.wasm'),logLevel:-1})})().catch(e=>{engine=null;throw e||new Error('speech')});
async function decode(pcm,grammar){
  const m=await load();return new Promise((ok,no)=>{const r=new m.KaldiRecognizer(RATE,grammar&&JSON.stringify(grammar)),w=[];let left=1,t;r.setWords(true);
    const end=e=>{clearTimeout(t);r.remove();e?no(e):ok(w)},tick=()=>{clearTimeout(t);if(left<=0)end();else t=setTimeout(()=>end(new Error('timeout')),15000)};
    r.on('result',e=>{w.push(...(e.result?.result||[]));left--;tick()});r.on('partialresult',()=>{left--;tick()});r.on('error',()=>end(new Error('speech')));
    for(let i=0;i<pcm.length;i+=8000){left++;r.acceptWaveformFloat(Float32Array.from(pcm.subarray(i,i+8000),x=>x/32768),RATE)}
    r.retrieveFinalResult();tick()});
}
// The start sound only confuses the recogniser, so skip past it. skip() gives the first sample worth hearing.
const skip=pcm=>Math.round(((findChirp(pcm)??430)+170)*RATE/1000);
// Ordinary words competing with the answer, so 'home' is not forced into 'Rome'.
const DECOYS=("i think it's it is um uh oh the a an of and or no yes yeah maybe wait what who is that i know don't know sorry home come some done don't room roam from for more door four floor sure right wrong ten then when them men man can can't cat hat bad dad good food blue you two do to too new now how house there where hair air bear care near here hear year ear see she we he me be tea three tree free green red bed said head yellow hello black back white light night right by my die dry high low go so no show slow know open over under other mother father brother water better letter later paper people little middle big pig dog long song wrong strong old cold gold hold told world word work first last fast past half laugh love live give five nine line time mine fine wine six sick quick stick king ring thing thinking drinking harris parents pairs peers hobbit robot heart part start smart party "
  +"sydney melbourne brisbane perth adelaide darwin canberra hobart london paris rome berlin madrid moscow new york toronto ottawa vancouver australia new zealand america canada england france germany italy spain china japan india norway sweden austria greece russia africa europe asia atlantic pacific indian arctic ocean monday tuesday wednesday thursday friday saturday sunday january june july december gold silver iron copper oxygen hydrogen nitrogen carbon helium mercury venus earth mars jupiter saturn neptune wheat rice barley corn almond peanut cashew walnut avocado tomato onion garlic vodka gin rum tequila whiskey brandy beer kangaroo koala wombat emu dingo platypus penguin queen king beatles one seven eight eleven twelve thirteen fifteen sixteen twenty thirty forty fifty sixty hundred thousand").split(' ');
async function listen(pcm,ps){ // -> [[part,start,end,sure]]
  const all=ps.flat();if(!all.length)return[];
  const strict=find(await decode(pcm,[...all,'[unk]']),ps);if(!strict.length)return[];
  const own=new Set(all),firm=find(await decode(pcm,[...all,...new Set(DECOYS.filter(w=>w&&!own.has(w))),'[unk]']),ps);
  return strict.map(h=>[...h,firm.some(f=>f[0]===h[0]&&Math.abs(f[1]-h[1])<.35)]);
}
/* ---------- small enough to send ----------
   The outline of a recording goes to the server for judging. The recording itself only leaves the phone if somebody has to listen to it. */
const pack=env=>{let s='';for(const x of env)s+=String.fromCharCode(Math.max(0,Math.min(255,Math.round(dB(x)*2.5))));return btoa(s)};
const unpack=b=>Float32Array.from(atob(b),c=>10**(c.charCodeAt(0)/50));
const squeeze=pcm=>Uint8Array.from(pcm,x=>128+Math.sign(x)*Math.round(127*Math.log1p(255*Math.min(1,Math.abs(x)/32767))/Math.log(256))); // half the size, same loudness range
const unsqueeze=b=>Int16Array.from(b,v=>Math.sign(v-128)*(Math.expm1(Math.min(1,Math.abs(v-128)/127)*Math.log(256))/255)*32767);
return{pack,unpack,squeeze,unsqueeze,RATE,parts,phrases,find,near,envelope,chirp,findChirp,prepare,align,verdict,wav,mix,micOn,micOff,micLive,wake,cut,skip,load,decode,listen,level:()=>level,dB};
})();
if(typeof module!=='undefined')module.exports=Voice;
