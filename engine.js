/* The rules of the game, with no browser or network code. The server holds one room object R per game and passes it
   through step(); view() is what one person is allowed to see. Same input, same output, so any server copy can run it. */
const Voice=typeof require!=='undefined'?require('./voice.js'):window.Voice,Stats=typeof require!=='undefined'?require('./stats.js'):window.Stats;
const Engine=(()=>{
const POINTS=10,MAXP=24,GRACE=350,CD=2700;
const str=(x,n)=>String(x??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n),int=(x,a,b,d)=>Number.isInteger(x)&&x>=a&&x<=b?x:d;
const shown=a=>String(a||'').split(';')[0].trim();

/* ---------- rooms ---------- */
function media(m){ // only the shapes we know, so nothing odd reaches other phones
  if(!m||typeof m!=='object')return 0;
  if(/^pics\/\w+\.svg$/.test(m.u))return{u:m.u};if(typeof m.w==='string'&&m.w)return{w:m.w.slice(0,150)};if(/^[a-z0-9]{20}$/.test(m.f))return{f:m.f};
  if(/^[\w-]{11}$/.test(m.y))return{y:m.y,s:int(m.s,0,1e6,0)};if(/^m[a-z0-9]{4,12}$/.test(m.v))return{v:m.v,k:m.k==='audio'?'audio':'video'};return 0}
const clean=l=>(Array.isArray(l)?l:[]).filter(Array.isArray).map(q=>[str(q[0],40),str(q[1],240),str(q[2],300),int(q[3],1,3,0),media(q[4]),q[5]?1:0]);
function questions(g){const qs=clean(g.qs).slice(0,60),spare=clean(g.spare).slice(0,200);return qs.concat(spare)}
function fresh(R,g){ // a new game in a new or existing room
  const n=Math.min(60,Array.isArray(g.qs)?g.qs.length:0),all=questions(g).length;
  R.o={cd:!!g.cd,zoom:!!g.zoom,dbl:!!g.dbl,hold:!!g.hold,cost:!!g.cost,secs:int(g.secs,5,30,10)};
  R.gid=(R.gid||0)+1;R.ord=[...Array(n).keys()];R.spare=[...Array(Math.max(0,all-n)).keys()].map(i=>i+n);R.undo=[];R.wait='';R.has={};
  const old=R.S||{};R.S={ph:'lobby',z:R.o.zoom,m:g.talk?'v':'b',r:old.r||0,n:0,N:n,cat:'',q:'',a:'',pl:(old.pl||[]).map(p=>[p[0],p[1],0,p[3],p[4],p[5]]),bz:[],cur:'',out:[],win:'',st:0};
  return R}
const create=(code,id,g)=>fresh({code,owner:id,solo:!g.play,tok:{},conn:{},off:{},raw:{},kick:[]},g);

/* ---------- helpers on a room ---------- */
const P=(R,id)=>R.S.pl.find(p=>p[0]===id),on=(R,id)=>!!R.conn[id];
const boss=R=>on(R,R.owner)?R.owner:(R.S.pl.find(p=>p[3])||[])[0]||''; // if the owner drops out, someone else can keep things moving
const pts=S=>S.tb?1:S.x2?POINTS*2:POINTS,Q=(R,qs)=>qs[R.ord[R.S.n-1]]||['','','',0,0,0];
const nextUp=S=>S.bz.find(b=>!S.out.includes(b[0]));
const can=(S,id)=>id!==S.sit&&(!S.tb||S.tb.includes(id)); // in a tie breaker only the tied players answer
const tied=S=>{const m=Math.max(...S.pl.map(p=>p[2]));return S.pl.filter(p=>p[2]===m).map(p=>p[0])};
const sitting=(R,q)=>q[5]&&!R.solo?R.owner:''; // you can't play a question you wrote
const keep=R=>{R.undo.push(JSON.stringify({ph:R.S.ph,pl:R.S.pl.map(p=>[p[0],p[2]]),bz:R.S.bz,cur:R.S.cur,out:R.S.out,win:R.S.win,a:R.S.a,sh:R.S.sh,st:R.S.st,by:R.S.by}));R.undo=R.undo.slice(-8)};
function score(R,id){const S=R.S,p=P(R,id);if(!p)return;p[2]+=pts(S);S.st=S.st&&S.st[0]===id?[id,S.st[1]+1]:[id,1]}
function reveal(R,qs){const S=R.S;S.ph='reveal';R.wait='';S.a=shown(Q(R,qs)[2]);if(!S.win)S.st=0}
const logged=S=>{if(S.ph==='reveal')S.log=Stats.add(S.log,Stats.entry(S,(S.v||[]).map(x=>[x.id,x.t])))}; // finished questions, for the stats
function next(R,qs,now,more){const S=R.S;logged(S);S.gk??=now;R.undo=[];if(S.N&&S.n>=S.N||S.tb&&!more)return end(R);
  S.n++;S.r++;const q=Q(R,qs);Object.assign(S,{cat:q[0],lv:q[3],q:'',a:'',sh:0,rk:0,v:0,snd:0,due:0,pick:0,ch:0,by:0,bz:[],cur:'',out:[],win:'',im:0,vid:0,x2:R.o.dbl&&S.N>1&&S.n===S.N&&!S.tb?1:0,bad:0,ph:'ready',cd:0,sit:sitting(R,q)});R.has={};
  const m=q[4];R.t=now;if(m&&m.w){R.wait='media';return}if(m&&m.f)S.im={id:m.f,u:'/api/clip?k='+m.f};else if(m&&m.u)S.im={id:m.u,u:m.u};ready(R,qs,now)}
function ready(R,qs,now){if(R.S.im){R.wait='have';R.t=now;if(!R.S.pl.some(p=>p[3]))count(R,qs,now)}else count(R,qs,now)}
function count(R,qs,now){if(!R.o.cd)return ask(R,qs,now);R.wait='cd';R.S.cd=now+CD}
function ask(R,qs,now){const q=Q(R,qs),S=R.S,m=q[4];R.wait='';S.q=q[1];if(m&&(m.y||m.v))S.vid={k:m.y?'video':m.k,...m};if(R.o.hold)S.ph='read';else open(R,now)}
function open(R,now){const S=R.S;S.ph='open';S.o=now;R.wait='';if(S.m==='v'){S.e=now+R.o.secs*1000;R.wait='listen'}}
function stop(R,qs,now){const S=R.S;if(S.ph!=='open'||S.m!=='v')return;S.ph='check';S.c=now;S.g=Voice.parts(Q(R,qs)[2]);S.snd={};S.due=S.pl.filter(p=>p[3]&&p[4]&&can(S,p[0])).map(p=>p[0]);R.wait='sounds';R.t=now;settle(R,qs)}
function settle(R,qs,late){ // everyone's sound is in (or time is up): work out who said it first
  const S=R.S;if(S.ph!=='check'||S.due.length&&!late)return;S.due=[];R.wait='';const by={},all=[];
  for(const[id,c]of Object.entries(S.snd))if(c&&P(R,id)){by[id]={env:unpack(c.env),t0:c.t0,floor:c.floor,peak:c.peak,chirp:c.chirp,shift:0,hits:c.hits||[]};all.push(by[id])}
  Voice.align(all);for(const id in by)S.snd[id].shift=by[id].shift;
    S.v=all.length&&S.g.length?Voice.verdict(by,S.g.length).map(x=>({id:x.id,t:Math.round(x.t),end:Math.round(x.end),sure:x.sure,via:x.via})):[];
  S.rk=S.v.map(x=>[x.id,x.t-S.v[0].t]);if(!S.g.length||R.solo){S.pick=1;return} // a separate host decides; so does whoever runs it when there's no answer to listen for
  keep(R);if(S.v.length){S.win=S.v[0].id;S.by='auto';score(R,S.win)}reveal(R,qs)}
function resolve(R){const S=R.S;R.wait='';if(S.ph!=='open')return;const b=nextUp(S);if(b){S.ph='judge';S.cur=b[0];S.sh=0}}
function tie(R,qs,now){ // sudden death between everyone sharing the lead: first right answer wins by a point
  const S=R.S,t=tied(S);if(t.length<2)return;logged(S);S.tb=t;
  const own=!R.solo&&t.includes(R.owner),i=R.spare.findIndex(x=>!(own&&qs[x]?.[5]));R.ord=R.ord.slice(0,S.n);if(S.N){R.ord.push(i<0?-1:R.spare.splice(i,1)[0]);S.N=S.n+1} // -1: no questions left, so ask one out loud
  S.ph='end';next(R,qs,now,true)}
function end(R){const S=R.S;logged(S);R.wait='';S.ph='end';S.cur='';S.im=0;S.vid=0;S.snd=0}
function skip(R,qs,now){const S=R.S;if(S.N){const x=R.spare.shift();if(x!==undefined)R.ord[S.n-1]=x;else{R.ord.splice(S.n-1,1);S.N--;if(!S.N)return end(R)}}S.n--;next(R,qs,now,true)}
const{unpack}=Voice;

/* ---------- what the person running the game can do ---------- */
const OWNER=['bad','up','down','kick','crown','close','again','end','undo'];
const acts={
  start(R,qs,now,i,a){if(R.S.ph!=='lobby')return;const n=R.S.N,o=a?.ord,all=n+R.spare.length;if(Array.isArray(o)&&o.length===all&&new Set(o).size===all&&o.every(x=>Number.isInteger(x)&&x>=0&&x<all)){R.ord=o.slice(0,n);R.spare=o.slice(n)}next(R,qs,now)},next(R,qs,now){if(R.S.ph==='reveal')next(R,qs,now)},
  tie(R,qs,now){const S=R.S;if(S.ph==='end'||S.ph==='reveal'&&(S.tb||S.N&&S.n>=S.N))tie(R,qs,now)},
  bad(R,qs,now){const S=R.S;if(S.ph==='reveal')S.bad=S.bad?0:1;else if(['read','open','judge','check'].includes(S.ph))skip(R,qs,now)}, // api/room.js keeps the shared list
  open(R,qs,now){if(R.S.ph==='read')open(R,now)},stop,
  skip(R,qs,now){if(['ready','read','open','judge','check'].includes(R.S.ph))skip(R,qs,now)},
  reveal(R,qs){if(['read','open','judge','check'].includes(R.S.ph)){keep(R);reveal(R,qs)}},
  show(R,qs){const S=R.S;if(S.ph==='judge'){S.sh=1;S.a=shown(Q(R,qs)[2])}},
  right(R,qs,now,i){const S=R.S;if(S.ph!=='judge'||i!==undefined&&i!==S.cur)return;keep(R);S.win=S.cur;score(R,S.cur);reveal(R,qs)},
  wrong(R,qs,now,i){const S=R.S;if(S.ph!=='judge'||i!==undefined&&i!==S.cur)return;keep(R);const p=P(R,S.cur);if(R.o.cost&&p&&!S.tb)p[2]-=POINTS/2;S.out=[...S.out,S.cur];const b=nextUp(S);S.cur='';
    if(S.sh)return reveal(R,qs); // the answer has been seen, so nobody else can have a go
    if(b){S.cur=b[0]}else if(S.pl.filter(x=>x[3]&&can(S,x[0])).every(x=>S.out.includes(x[0])))reveal(R,qs);else S.ph='open'},
  award(R,qs,now,i){const S=R.S,p=P(R,i);if(!p&&i!=='none'||!['check','reveal'].includes(S.ph)||S.win===i)return;keep(R);const w=S.win&&P(R,S.win);if(w)w[2]-=pts(S);S.win=p?i:'';S.by='person';if(p)score(R,i);reveal(R,qs)},
  end(R){if(R.S.ph!=='lobby')end(R)},
  undo(R){const s=R.undo.pop();if(!s)return;const o=JSON.parse(s),was=new Map(o.pl);delete o.pl;for(const p of R.S.pl)if(was.has(p[0]))p[2]=was.get(p[0]);Object.assign(R.S,o);if(R.S.ph==='check')R.S.pick=1},
  up(R,qs,now,i){const p=P(R,i);if(p)p[2]+=5},down(R,qs,now,i){const p=P(R,i);if(p)p[2]-=5},
  kick(R,qs,now,i){if(i===R.owner)return;const S=R.S;R.kick=[...R.kick,i].slice(-30);S.pl=S.pl.filter(p=>p[0]!==i);S.bz=S.bz.filter(b=>b[0]!==i);delete R.conn[i];delete R.tok[i];if(S.due)S.due=S.due.filter(x=>x!==i);if(S.snd)delete S.snd[i];
    if(S.cur===i){const b=nextUp(S);S.cur=b?b[0]:'';S.ph=b?'judge':'open'}settle(R,qs)},
  crown(R,qs,now,i){const was=R.owner;if(!P(R,i)||i===was||!on(R,i))return;if(R.solo&&!P(R,was))R.S.pl.push([was,R.raw[was]||'Host',0,on(R,was)?1:0,0,-1]);R.owner=i;R.solo=false},
  close(R){R.S.bye=1}
};

/* ---------- everything that can happen to a room. Changes R; returns a reason if it was refused ---------- */
function step(R,qs,a,now){
  const S=R.S,id=a.id;
  if(a.k==='hi'){
    if(R.kick.includes(id))return'kicked';if(R.tok[id]&&R.tok[id]!==a.tok)return'taken';
    if(a.tv){R.conn[id]=a.conn;R.tok[id]=a.tok;return}
    const raw=str(a.name,16)||'Player',solo=R.solo&&id===R.owner;let me=P(R,id);
    if(!me&&!solo){ // gone a while and back on another phone with the same name: take the old seat. Never the owner's, which carries control
      const seat=S.pl.find(x=>!x[3]&&x[0]!==R.owner&&x[1].toLowerCase()===raw.toLowerCase()&&now-(R.off[x[0]]||0)>15000);
      if(seat){const was=seat[0];delete R.tok[was];const n=JSON.parse(JSON.stringify(R).replaceAll(was,id));for(const k in R)delete R[k];Object.assign(R,n);me=P(R,id)}}
    const T=R.S,uniq=()=>{let n=raw,i=2;while(T.pl.some(x=>x!==me&&x[1].toLowerCase()===n.toLowerCase()))n=raw.slice(0,13)+' '+i++;return n},av=int(a.av,0,15,-1);
    if(me){if(R.raw[id]&&R.raw[id]!==raw)me[1]=uniq();if(av>=0)me[5]=av;me[3]=1}
    else if(!solo){if(T.pl.length>=MAXP)return'full';T.pl.push([id,uniq(),0,1,0,av])}
    if(typeof a.sb==='string'&&/^\d{1,5}:[A-Za-z0-9+/=]{1,1500}$/.test(a.sb))(R.sb??={})[id]=a.sb;R.raw[id]=raw;R.tok[id]=a.tok;R.conn[id]=a.conn;delete R.off[id];return}
  if(a.k==='left'){if(R.conn[id]!==a.conn)return;delete R.conn[id];R.off[id]=now;const p=P(R,id);if(p){p[3]=0;if(S.due&&S.due.length){S.due=S.due.filter(x=>x!==id);settle(R,qs)}}return}
  if(a.k==='tick'){const d=due(R);if(!d||now<d)return;
    if(R.wait==='media')return skip(R,qs,now);if(R.wait==='have')return count(R,qs,now);if(R.wait==='cd')return ask(R,qs,now);if(R.wait==='listen')return stop(R,qs,now);if(R.wait==='sounds')return settle(R,qs,true);if(R.wait==='grace')return resolve(R);return}
  if(a.k==='media'){if(R.wait!=='media'||a.r!==S.r)return;if(!a.im)return skip(R,qs,now);S.im=a.im;return ready(R,qs,now)}
  if(a.k==='act'){const b=boss(R);if(id!==b||OWNER.includes(a.a)&&id!==R.owner)return'not allowed';if(a.r!==undefined&&a.r!==S.r||a.ph!==undefined&&a.ph!==S.ph)return; // meant for a screen that has gone
    if(a.a==='again'){R.solo=!a.g.play;fresh(R,a.g);const me=P(R,id);if(R.solo)R.S.pl=R.S.pl.filter(p=>p[0]!==id);else if(!me)R.S.pl.push([id,str(a.g.name,16)||'Host',0,1,0,int(a.g.av,0,15,-1)]);return}
    if(['right','wrong'].includes(a.a)&&!S.sh&&Q(R,qs)[2]&&!(R.solo&&id===R.owner)&&S.sit!==id)return'show the answer first';
    if(Object.hasOwn(acts,a.a))acts[a.a](R,qs,now,a.i,a);return}
  const me=P(R,id);if(!me)return;
  if(a.k==='mic'){me[4]=int(a.v,0,3,0);return}
  if(a.k==='have'){if(R.wait!=='have'||!S.im||a.im!==S.im.id)return;R.has[id]=1;if(S.pl.every(p=>!p[3]||R.has[p[0]]))count(R,qs,now);return}
  if(a.k==='buzz'){if(S.m!=='b'||a.r!==S.r||!['open','judge'].includes(S.ph)||S.sh||!can(S,id)||S.bz.some(x=>x[0]===id))return;
    const t=Math.round(Math.min(now,Math.max(Number.isFinite(a.t)?a.t:now,S.o,now-8000)));S.bz=[...S.bz,[id,t]].sort((x,y)=>x[1]-y[1]);if(S.ph==='open'&&R.wait!=='grace'){R.wait='grace';R.t=now}return}
  if(a.k==='challenge'){if(S.ph==='reveal'&&S.m==='v'&&!S.ch)S.ch=id;return}
  if(a.k==='sound'){if(S.ph!=='check'||a.r!==S.r||!S.due||!S.due.includes(id))return;const c=a.c;
    if(!c||typeof c.env!=='string'||c.env.length>9000||!/^[A-Za-z0-9+/=]+$/.test(c.env)||![c.t0,c.floor,c.peak].every(Number.isFinite)){S.due=S.due.filter(x=>x!==id);return settle(R,qs)}
    S.snd[id]={env:c.env,t0:c.t0,floor:c.floor,peak:c.peak||1,chirp:Number.isFinite(c.chirp)?c.chirp:null,f:/^[a-z0-9]{20}$/.test(c.f)?c.f:'',hits:[],text:''};return}
  if(a.k==='heard'){if(a.r!==S.r||!S.snd||!S.snd[id])return;const c=S.snd[id];if(typeof a.text==='string')c.text=str(a.text,160);if(a.fail)c.fail=1;
    if(S.ph==='check'&&(Array.isArray(a.hits)||a.fail)&&S.due.includes(id)){if(a.hits)c.hits=a.hits.filter(h=>Array.isArray(h)&&h.slice(0,3).every(Number.isFinite)).slice(0,30).map(h=>[h[0]|0,h[1],h[2],!!h[3]]);c.done=1;S.due=S.due.filter(x=>x!==id);settle(R,qs)}return}
}
// when the room next needs a nudge, whoever is or isn't connected
const due=R=>({media:R.t+8000,have:R.t+5000,cd:R.S.cd,listen:R.S.e,sounds:R.t+20000,grace:R.t+GRACE})[R.wait]||0;

/* ---------- what one person sees. Answers stay on the server until they are meant to be seen ---------- */
function view(R,qs,id){
  const{...S}=R.S,b=boss(R),full=id===R.owner,adm=id===b?(full?2:1):0,q=Q(R,qs);
  S.adm=adm;S.own=R.owner;S.solo=R.solo?1:0;S.undo=adm===2?R.undo.length:0;if(adm===1)S.away=1;
  if(S.n>0&&S.ph!=='lobby'&&S.ph!=='end'){S.hasA=q[2]?1:0;if(full&&(R.solo||S.sit===id))S.ans=shown(q[2])}
  if(S.snd&&!(S.ch||adm&&(S.pick||R.solo)&&S.ph!=='check'||adm&&S.pick))delete S.snd; // recordings' outlines only go where they are shown
  if(full&&S.ph==='lobby'&&R.sb)S.sb=Object.values(R.sb);
  if(S.vid&&!adm)S.vid={k:S.vid.k};if(S.ph!=='check')delete S.g;if(!['lobby','reveal','end'].includes(S.ph))delete S.log;return S;
}
return{create,fresh,questions,step,due,view,boss,Q,POINTS,MAXP};
})();
if(typeof module!=='undefined')module.exports=Engine;
