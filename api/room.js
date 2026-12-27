/* Live rooms. Phones connect here over WebSocket. The room itself lives in Redis, so any copy of this function can
   serve any phone, and a room carries on when a phone, a connection or a whole copy goes away. */
const http=require('http'),crypto=require('crypto'),{WebSocketServer}=require('ws'),store=require('../lib-store.js'),E=require('../engine.js');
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
const send=(ws,o)=>{if(ws.readyState===1)ws.send(JSON.stringify(o))};
const ID=/^p[a-z0-9]{8,12}$/,TOK=/^[a-z0-9]{24}$/;

const server=http.createServer(async(q,s)=>{s.setHeader('content-type','application/json');s.setHeader('cache-control','no-store');let redis=false;try{redis=(await store.db()?.ping())==='PONG'}catch{}s.statusCode=redis?200:503;s.end(JSON.stringify({ok:redis,redis}))});
const wss=new WebSocketServer({server,maxPayload:300*1024});
wss.on('connection',ws=>{
  ws.conn=ME+rnd(8,'abcdefghijklmnopqrstuvwxyz0123456789');ws.n=0;ws.alive=true;let room=null,queue=Promise.resolve();
  const bucket=setInterval(()=>{ws.n=0},1000);
  const on=async d=>{
    if(d.ping){send(ws,{pong:[d.ping,ws.at]});return}
    if(d.hi){const h=d.hi;if(ws.id||!ID.test(h.id)||!TOK.test(h.tok))return;if(!store.db())return send(ws,{err:'nodb'});
      let code=String(h.code||'').toUpperCase();
      if(h.create){let ok=null;for(let i=0;i<6&&!ok;i++){code=rnd(4,'BCDFGHJKLMNPQRSTVWXZ');const R=E.create(code,h.id,h.create),db=store.db();await db.set(key(code)+':q:'+R.gid,JSON.stringify(E.questions(h.create)),'EX',TTL);ok=await db.set(key(code),'1|'+JSON.stringify(R),'EX',TTL,'NX')}if(!ok)return send(ws,{err:'busy'})}
      if(!/^[A-Z]{4}$/.test(code))return send(ws,{err:'noroom'});
      room=await join(code);if(!room||room.R.S.bye)return send(ws,{err:'noroom'});
      room.socks.add(ws);const no=await change(room,{k:'hi',id:h.id,tok:h.tok,name:h.name,av:h.av,tv:!!h.tv,sb:h.sb,conn:ws.conn});
      if(no){room.socks.delete(ws);return send(ws,{err:no})}
      ws.id=h.id;ws.room=room;send(ws,{code});show(room);return}
    if(!room||!ws.id)return;let a=null;
    if(d.act){a={k:'act',a:String(d.act),i:typeof d.i==='string'?d.i:undefined,r:d.r,ph:d.ph,ord:d.ord,id:ws.id};
      if(a.a==='again'){if(ws.id!==room.R.owner)return;const g=d.g||{},gid=room.R.gid+1;await store.db().set(key(room.code)+':q:'+gid,JSON.stringify(E.questions(g)),'EX',TTL);a.g={...g,qs:(g.qs||[]).map(()=>[]),spare:(g.spare||[]).map(()=>[])};a.g.qs.length=Math.min(60,a.g.qs.length)}}
    else if(d.buzz)a={k:'buzz',r:d.buzz.r,t:d.buzz.t,id:ws.id};else if('mic'in d)a={k:'mic',v:d.mic,id:ws.id};else if(d.have)a={k:'have',im:String(d.have),id:ws.id};
    else if(d.sound)a={k:'sound',r:d.sound.r,c:d.sound.c,id:ws.id};else if(d.heard)a={k:'heard',r:d.heard.r,hits:d.heard.hits,text:d.heard.text,fail:d.heard.fail,id:ws.id};else if(d.challenge)a={k:'challenge',id:ws.id};
    if(a?.a==='bad'&&ws.id===room.R.owner&&room.R.S.n>0){ // only ready-made questions go on the shared list
      const S=room.R.S,q=E.Q(room.R,room.qs),k=qkey(q[1],q[2],q[4]),r=S.r,no=await change(room,a);if(no||a.r!==undefined&&a.r!==r||!BANK.has(k))return;
      const off=room.R.S.r===r&&room.R.S.ph==='reveal'&&!room.R.S.bad;if(off)await store.db().hdel('tb:bad',k);else if(await store.db().hlen('tb:bad')<800)await store.db().hset('tb:bad',k,JSON.stringify({c:BANK.get(k),a:q[2],at:new Date().toISOString().slice(0,10)}));return}
    if(a)await change(room,a);
  };
  ws.on('message',(b,bin)=>{ws.alive=true;ws.at=Date.now();if(bin||++ws.n>40)return;let d;try{d=JSON.parse(b)}catch{return}if(!d||typeof d!=='object')return;const at=ws.at;
    if(d.ping){send(ws,{pong:[d.ping,at]});return}queue=queue.then(()=>on(d)).catch(e=>console.error('msg',e.message))});
  ws.on('error',()=>{});
  ws.on('close',()=>{clearInterval(bucket);if(!room)return;const r=room;r.socks.delete(ws);
    // connections are cut now and then and come straight back, so wait before calling it leaving
    setTimeout(()=>{(ws.id?change(r,{k:'left',id:ws.id,conn:ws.conn}):Promise.resolve()).catch(()=>{}).then(()=>forget(r))},5000)});
});
setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}},15000).unref();
wss.on('connection',ws=>ws.on('pong',()=>{ws.alive=true}));
// If a whole copy of this function disappears it can't say its phones left, so the others notice its silence
setInterval(()=>{const now=Date.now();for(const r of rooms.values()){if(!r.socks.size||!r.R)continue;store.db().publish(chan(r.code),'@'+ME).catch(()=>{});
  for(const[id,c]of Object.entries(r.R.conn)){const who=c.slice(0,12);if(who!==ME&&now-(r.peers.get(who)||r.born)>50000)change(r,{k:'left',id,conn:c}).catch(()=>{})}}},20000).unref();
module.exports=server;
