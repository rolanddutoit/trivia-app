/* Live rooms. Each phone holds one streamed reply open to hear about changes, and posts what it does. The room itself lives in Redis, so any copy of this function can
   serve any phone, and a room carries on when a phone, a connection or a whole copy goes away. */
const crypto=require('crypto'),store=require('../lib-store.js'),E=require('../engine.js');
const{PACKS}=require('../questions.js'),qkey=(q,a,m)=>m?q+'|'+String(a).split(';')[0].trim():q,BANK=new Map(Object.entries(PACKS).flatMap(([c,l])=>l.map(q=>[qkey(q[0],q[1],q[4]),c])));
const TTL=12*3600,ME=crypto.randomBytes(6).toString('hex'),rooms=new Map(); // code -> {code,R,qs,gid,socks,timer}
const rnd=(n,a)=>Array.from(crypto.randomBytes(n),b=>a[b%a.length]).join('');
// Save only if nobody else saved first, and tell every copy in the same step
const SAVE=`local c=redis.call('GET',KEYS[1]);local v=0;if c then v=tonumber(string.match(c,'^(%d+)|')) end
if v~=tonumber(ARGV[1]) then return c or '' end
redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]);redis.call('PUBLISH',KEYS[2],ARGV[2]);return 'ok'`;
const key=c=>'tb:room:'+c,chan=c=>'tb:live:'+c;
const read=t=>{const i=t.indexOf('|');return{v:+t.slice(0,i),R:JSON.parse(t.slice(i+1))}};

let sub;function listen(){if(sub)return sub;sub=store.open();
  sub.on('message',(c,m)=>{const room=rooms.get(c.slice(8));if(!room)return;if(m[0]==='@'){room.peers.set(m.slice(1),Date.now());return}take(room,m).catch(e=>console.error('take',e.message))});
  let first=true;sub.on('ready',()=>{if(!first)for(const r of rooms.values())reload(r).catch(()=>{});first=false});return sub}
async function take(room,text){const n=read(text);if(room.R&&n.v<=room.v)return;await adopt(room,n)}
async function adopt(room,n){if(n.R.gid!==room.gid){const q=await store.db().get(key(n.R.code)+':q:'+n.R.gid);if(q){room.qs=JSON.parse(q);room.gid=n.R.gid}}if(room.R&&n.v<=room.v)return;room.R=n.R;room.v=n.v;show(room)}
async function reload(room){const t=await store.db().get(key(room.code));if(t)await take(room,t);return!!t}
async function join(code){let room=rooms.get(code);if(room){await room.ready;if(!room.R)await reload(room);return room.R?room:null}
  room={code,R:null,v:0,qs:[],gid:0,socks:new Set(),timer:0,busy:Promise.resolve(),peers:new Map(),born:Date.now()};rooms.set(code,room);
  room.ready=(async()=>{await listen().subscribe(chan(code));await reload(room)})();await room.ready;if(!room.R){forget(room);return null}return room}
function forget(room){if(room.socks.size)return;clearTimeout(room.timer);rooms.delete(room.code);sub?.unsubscribe(chan(room.code)).catch(()=>{})}

// Change a room: apply the rules, save, and if another copy got in first, start again from what it saved
function change(room,action){const run=async()=>{
  for(let i=0;i<12;i++){
    const v=room.v,before=JSON.stringify(room.R),R=JSON.parse(before),was=R.S.r+R.wait,no=E.step(R,room.qs,action,Date.now()),after=JSON.stringify(R);if(no)return no;if(after===before)return;
    const got=await store.db().eval(SAVE,2,key(room.code),chan(room.code),v,(v+1)+'|'+after,TTL);
    if(got==='ok'){await adopt(room,{v:v+1,R});if(R.wait==='media'&&was!==R.S.r+R.wait)picture(room);return}
    if(!got)return'gone';room.v=-1;await adopt(room,read(got));
  }return'busy'};
  const p=room.busy.then(run,run);room.busy=p.catch(()=>{});return p}
function show(room){ // send each phone its own view, and set an alarm for whatever has to happen next
  for(const ws of room.socks){if(!ws.id)continue;if(room.R.kick.includes(ws.id)){send(ws,{err:'kicked'});ws.close();continue}const s=JSON.stringify(E.view(room.R,room.qs,ws.id));if(s!==ws.last){ws.last=s;if(ws.readyState===1)ws.send('{"s":'+s+'}')}}
  clearTimeout(room.timer);const d=E.due(room.R);if(d&&room.socks.size)room.timer=setTimeout(()=>change(room,{k:'tick'}).catch(()=>{}),Math.max(0,d-Date.now())+5);
}
// Find the main freely licensed photo of a Wikipedia article
const WIKI=process.env.WIKI_API||'https://en.wikipedia.org/w/api.php';
async function picture(room){
  const R=room.R,r=R.S.r,m=(room.qs[R.ord[R.S.n-1]]||[])[4];let im=null;
  try{const api=async q=>(await fetch(WIKI+'?action=query&format=json&formatversion=2&'+q,{signal:AbortSignal.timeout(5000),headers:{'user-agent':'TriviaBuzzers/1.0 (https://github.com/rolanddutoit/trivia-app)'}})).json();
    const p=(await api('redirects=1&prop=pageimages&piprop=thumbnail|name&pithumbsize=960&pilicense=free&titles='+encodeURIComponent(m.w))).query?.pages?.[0];
    if(p?.thumbnail&&/^https:\/\/[a-z]+\.wikimedia\.org\//.test(p.thumbnail.source)){let cr='Wikimedia Commons';
      try{const x=(await api('prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=Artist|LicenseShortName&titles='+encodeURIComponent('File:'+p.pageimage))).query.pages[0].imageinfo[0].extmetadata;cr=[(x.Artist?.value||'').replace(/<[^>]*>/g,'').replace(/&[a-z#0-9]+;/g,' ').replace(/\s+/g,' ').trim().slice(0,60),x.LicenseShortName?.value,cr].filter(Boolean).join(', ')}catch{}
      im={id:p.thumbnail.source,u:p.thumbnail.source,cr}}}catch(e){console.error('wiki',e.message)}
  await change(room,{k:'media',r,im});
}
const send=(ws,o)=>ws.send(JSON.stringify(o));
const ID=/^p[a-z0-9]{8,12}$/,TOK=/^[a-z0-9]{24}$/,LONGEST=285e3; // finish just before Vercel would cut us off at 300 s
const lines=new Set();
const body=async q=>{const parts=[];let n=0;for await(const c of q){n+=c.length;if(n>400*1024)throw Error('too big');parts.push(c)}return JSON.parse(Buffer.concat(parts).toString()||'{}')};

// A phone opens its line: join or create the room, then keep the reply open and write each new view to it
async function live(q,s,h){
  s.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','x-accel-buffering':'no'});
  const ws={conn:ME+rnd(8,'abcdefghijklmnopqrstuvwxyz0123456789'),readyState:1,send(x){if(this.readyState===1)s.write(x+'\n')},close(){if(this.readyState===1){this.readyState=3;s.end()}}};
  let room=null,done;const over=new Promise(r=>done=r);const shut=()=>{ws.readyState=3;done()};s.on('close',shut);s.on('error',shut);lines.add(ws);ws.send('{}');
  const no=x=>{send(ws,{err:x});ws.close()},end=setTimeout(()=>ws.close(),LONGEST);
  try{
    if(!h||!ID.test(h.id)||!TOK.test(h.tok))return no('noroom');if(!store.db())return no('nodb');
    let code=String(h.code||'').toUpperCase();
    if(h.create){let ok=null;for(let i=0;i<6&&!ok;i++){code=rnd(4,'BCDFGHJKLMNPQRSTVWXZ');const R=E.create(code,h.id,h.create),db=store.db();await db.set(key(code)+':q:'+R.gid,JSON.stringify(E.questions(h.create)),'EX',TTL);ok=await db.set(key(code),'1|'+JSON.stringify(R),'EX',TTL,'NX')}if(!ok)return no('busy')}
    if(!/^[A-Z]{4}$/.test(code))return no('noroom');
    room=await join(code);if(room)await reload(room);if(!room||room.R.S.bye)return no('noroom');
    room.socks.add(ws);const bad=await change(room,{k:'hi',id:h.id,tok:h.tok,name:h.name,av:h.av,tv:!!h.tv,sb:h.sb,conn:ws.conn});
    if(bad)return no(bad);ws.id=h.id;send(ws,{code,conn:ws.conn});show(room);await over;
  }catch(e){console.error('live',e.message);ws.close()}
  finally{clearTimeout(end);lines.delete(ws);if(room){room.socks.delete(ws);
    // lines are swapped now and then and phones come straight back, so wait before calling it leaving
    if(ws.id){await new Promise(r=>setTimeout(r,5000));await change(room,{k:'left',id:ws.id,conn:ws.conn}).catch(()=>{})}forget(room)}}
}
// A phone does something. This may reach a different copy from the one holding its line, so read the room afresh and check who it is
async function said(d){
  if(!d||!ID.test(d.id)||!/^[A-Z]{4}$/.test(d.code)||!Array.isArray(d.m))return'bad';
  const room=await join(d.code);if(!room)return'noroom';await reload(room);if(room.R.tok[d.id]!==d.tok||typeof d.tok!=='string')return'taken';
  try{for(const m of d.m.slice(0,40))if(m&&typeof m==='object')await act(room,d.id,m)}finally{clearTimeout(room.idle);room.idle=setTimeout(()=>forget(room),60000)}
}
async function act(room,id,d){let a=null;
  if(d.bye)a={k:'left',id,conn:String(d.bye)};
  else if(d.act){a={k:'act',a:String(d.act),i:typeof d.i==='string'?d.i:undefined,r:d.r,ph:d.ph,ord:d.ord,id};
    if(a.a==='again'){if(id!==room.R.owner)return;const g=d.g||{},gid=room.R.gid+1;await store.db().set(key(room.code)+':q:'+gid,JSON.stringify(E.questions(g)),'EX',TTL);a.g={...g,qs:(g.qs||[]).map(()=>[]),spare:(g.spare||[]).map(()=>[])};a.g.qs.length=Math.min(60,a.g.qs.length)}}
  else if(d.buzz)a={k:'buzz',r:d.buzz.r,t:d.buzz.t,id};else if('mic'in d)a={k:'mic',v:d.mic,id};else if(d.have)a={k:'have',im:String(d.have),id};
  else if(d.sound)a={k:'sound',r:d.sound.r,c:d.sound.c,id};else if(d.heard)a={k:'heard',r:d.heard.r,hits:d.heard.hits,text:d.heard.text,fail:d.heard.fail,id};else if(d.challenge)a={k:'challenge',id};
  if(a?.a==='bad'&&id===room.R.owner&&room.R.S.n>0){ // only ready-made questions go on the shared list
    const S=room.R.S,q=E.Q(room.R,room.qs),k=qkey(q[1],q[2],q[4]),r=S.r,no=await change(room,a);if(no||a.r!==undefined&&a.r!==r||!BANK.has(k))return;
    const off=room.R.S.r===r&&room.R.S.ph==='reveal'&&!room.R.S.bad;if(off)await store.db().hdel('tb:bad',k);else if(await store.db().hlen('tb:bad')<800)await store.db().hset('tb:bad',k,JSON.stringify({c:BANK.get(k),a:q[2],at:new Date().toISOString().slice(0,10)}));return}
  if(a)await change(room,a);
}
module.exports=async(q,s)=>{
  const at=Date.now();if(q.headers.origin==='https://rolanddutoit.github.io'){s.setHeader('access-control-allow-origin',q.headers.origin);s.setHeader('vary','origin')} // the same page is also served from GitHub
  const out=(n,o)=>{s.statusCode=n;s.setHeader('content-type','application/json');s.setHeader('cache-control','no-store');s.end(JSON.stringify(o))};
  if(q.method!=='POST'){let ok=false;try{ok=(await store.db()?.ping())==='PONG'}catch{}return out(ok?200:503,{ok,redis:ok})}
  let d;try{d=await body(q)}catch{return out(400,{err:'bad'})}
  if(d.ping)return out(200,{pong:[d.ping,at]});if(d.hi)return live(q,s,d.hi);
  try{const e=await said(d);out(200,e?{err:e}:{ok:1})}catch(e){console.error('said',e.message);out(500,{err:'busy'})}
};
setInterval(()=>{for(const l of lines)l.send('{}')},4000).unref(); // so a phone can tell a quiet line from a dead one
// If a whole copy of this function disappears it can't say its phones left, so the others notice its silence
setInterval(()=>{const now=Date.now();for(const r of rooms.values()){if(!r.socks.size||!r.R)continue;store.db().publish(chan(r.code),'@'+ME).catch(()=>{});
  for(const[id,c]of Object.entries(r.R.conn)){const who=c.slice(0,12);if(who!==ME&&now-(r.peers.get(who)||r.born)>50000)change(r,{k:'left',id,conn:c}).catch(()=>{})}}},20000).unref();
