/* Who answers what, how often and how fast. The game keeps a short log of finished questions; everything here is worked out from it.
   One log entry: {r: round, c: category, l: difficulty 1-3, w: winner's ID or '', p: [IDs who were playing], a: [[ID, ms from the question opening, 1 right | 0 wrong | 2 not judged]]} */
const Stats=(()=>{
/* ---------- the log ---------- */
function entry(s,said){ // s: the state while the answer is showing; said: [[ID, time]] of everyone heard giving the right answer
  const had=(id,l)=>l.some(x=>x[0]===id),ms=t=>Math.max(0,Math.round(t-(s.o||t)));
  const a=s.m==='v'?(s.win?said||[]:[]).map(([id,t])=>[id,ms(t),1]):(s.bz||[]).map(([id,t])=>[id,ms(t),id===s.win?1:(s.out||[]).includes(id)?0:2]);
  if(s.win&&!had(s.win,a))a.push([s.win,null,1]); // points given by hand
  return{r:s.r,c:s.cat||'Other questions',l:s.lv||0,w:s.win||'',p:s.pl.filter(p=>(p[3]||had(p[0],a))&&p[0]!==s.sit).map(p=>p[0]),a};
}
const add=(log,e)=>[...(log||[]).filter(x=>x.r!==e.r),e].slice(-200); // a corrected question replaces its first version

/* ---------- the sums ---------- */
const zero=()=>({n:0,won:0,ans:0,right:0,judged:0,ms:0,timed:0});
function count(t,e,id){ // add one question to one person's totals
  if(!e.p.includes(id))return;t.n++;if(e.w===id)t.won++;const x=e.a.find(a=>a[0]===id);if(!x)return;t.ans++;if(x[2]===1)t.right++;if(x[2]<2)t.judged++;if(x[1]!=null){t.ms+=x[1];t.timed++}
}
function sums(games){ // -> {ID: {all, cat:{name:totals}, lv:{1..3:totals}, beat:{ID:[I won, they won]}, games, first}}
  const out={};
  for(const g of games){
    for(const p of g.pl){const id=p[0],o=out[id]??={all:zero(),cat:{},lv:{},beat:{},games:0,first:0};if(!g.log.some(e=>e.p.includes(id)))continue;o.games++;if(g.done&&g.pl.length>1&&p[2]>0&&p[2]>=Math.max(...g.pl.map(x=>x[2])))o.first++;
      for(const e of g.log){count(o.all,e,id);count(o.cat[e.c]??=zero(),e,id);if(e.l)count(o.lv[e.l]??=zero(),e,id);
        if(e.p.includes(id)&&e.w)for(const q of e.p)if(q!==id&&(e.w===id||e.w===q)){(o.beat[q]??=[0,0])[e.w===id?0:1]++}}
      for(const k in o.cat)if(!o.cat[k].n)delete o.cat[k]}}
  return out;
}
const pc=(a,b)=>b?Math.round(a/b*100):null;

/* ---------- this phone's record of past games ---------- */
const KEY='tb-stats';
const past=()=>{try{const x=JSON.parse(localStorage.getItem(KEY));return Array.isArray(x)?x:[]}catch{return[]}};
let sig='';
function save(s,me){ // called on every change; the same game overwrites itself
  if(!s.gk||!s.log?.length)return;const now=JSON.stringify([s.gk,s.log.length,s.log.at(-1),s.ph==='end',s.pl.map(p=>[p[0],p[1],p[2]])]);if(now===sig)return;sig=now;let l=past();const i=l.findIndex(g=>g.k===s.gk),old=l[i],pl=s.pl.map(p=>[p[0],p[1],p[2],p[5]]);
  for(const p of old?.pl||[])if(!pl.some(x=>x[0]===p[0])&&s.log.some(e=>e.p.includes(p[0])))pl.push(p); // left early, still counts
  const g={k:s.gk,me:me||old?.me||'',m:s.m,done:s.ph==='end'?1:0,pl,log:s.log};if(old&&JSON.stringify(old)===JSON.stringify(g))return;
  if(i<0)l.push(g);else l[i]=g;l=l.slice(-60);while(l.length)try{localStorage.setItem(KEY,JSON.stringify(l));return}catch{l.shift()}
}

/* ---------- the screen ---------- */
let box=null;const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),LV=['','Easy','Medium','Hard'];
function open({s=null,me=''}={}){ // s: the room this phone is in, if any
  close();const now=s?.log?.length?[{k:s.gk,m:s.m,done:s.ph==='end',pl:s.pl.map(p=>[p[0],p[1],p[2],p[5]]),log:s.log}]:null;let all=!now,who='',sure=false;
  box=document.createElement('dialog');box.className='stats';box.setAttribute('aria-label','Stats');document.body.append(box);box.onclose=()=>{box?.remove();box=null};
  const draw=()=>{
    const games=all?past():now,mine=new Set([me,...games.map(g=>g.me)].filter(Boolean)),T=sums(games),names={};for(const g of games)for(const p of g.pl)names[p[0]]=[p[1],p[3]];if(s)for(const p of s.pl)names[p[0]]=[p[1],p[5]];
    const name=id=>((typeof Fun!=='undefined'?Fun.av(names[id]?.[1])+' ':'')+(names[id]?.[0]||'Someone')).trim(),room=s?new Set(s.pl.map(p=>p[0])):null;
    let ids=Object.keys(T).filter(id=>T[id].all.n);if(all&&room){const here=ids.filter(id=>room.has(id));if(here.length)ids=here}
    ids.sort((a,b)=>pc(T[b].all.won,T[b].all.n)-pc(T[a].all.won,T[a].all.n)||T[b].all.n-T[a].all.n);ids=ids.slice(0,24);
    if(!ids.includes(who))who=ids.find(id=>mine.has(id))||ids[0]||'';const t=T[who],you=mine.has(who),others=ids.filter(id=>id!==who);
    const avg=(f)=>{const o=zero();for(const id of others){const x=f(T[id]);if(x)for(const k in o)o[k]+=x[k]}return o};
    const speed=x=>x.timed?(x.ms/x.timed/1000).toFixed(1)+' s':'–',per=(a,b)=>b?pc(a,b)+'%':'–';
    const row=(label,x,o)=>{const p=pc(x.won,x.n)||0,q=pc(o.won,o.n);return`<div class="sbar"><div><b>${label}</b><span>${x.won} of ${x.n}</span><b>${p}%</b></div><i role="img" aria-label="${p}%${q===null?'':', others average '+q+'%'}"><u style="width:${p}%"></u>${q===null?'':`<s style="left:${q}%"></s>`}</i></div>`};
    const cats=t?Object.entries(t.cat).sort((a,b)=>pc(b[1].won,b[1].n)-pc(a[1].won,a[1].n)||b[1].n-a[1].n):[],voice=games.some(g=>g.m==='v'),buzz=games.some(g=>g.m!=='v');
    box.innerHTML=`<div class="row sp"><h2>Stats</h2><button data-x="close" type="button">Close</button></div>
    ${now?`<div class="row"><button type="button" data-x="now" aria-pressed="${!all}">This game</button><button type="button" data-x="all" aria-pressed="${all}">All games</button></div>`:''}
    ${!t?'<p>No stats yet. They start after the first finished question.</p>':`
    <div class="card"><b>Everyone${all&&room?' in this room':''}</b><div class="scroll"><table><thead><tr><th>Player</th><th>Won</th><th>Answered</th>${buzz?'<th>Correct</th>':''}<th>Speed</th></tr></thead><tbody>${ids.map(id=>{const x=T[id].all;return`<tr class="${id===who?'on':''}"><th scope="row"><button type="button" data-w="${esc(id)}" aria-pressed="${id===who}">${esc(name(id))}</button></th><td>${per(x.won,x.n)}</td><td>${per(x.ans,x.n)}</td>${buzz?`<td>${per(x.right,x.judged)}</td>`:''}<td>${speed(x)}</td></tr>`}).join('')}</tbody></table></div><p class="sm">Tap a player to see them below.</p></div>
    <div class="who" style="padding:0"><h2>${esc(name(who))}</h2><p>${all?`${t.games} game${t.games===1?'':'s'}, ${t.first} won. `:''}Won ${t.all.won} of ${t.all.n} questions.</p></div>
    <div class="card"><b>Questions won by category</b>${cats.map(([c,x])=>row(esc(c),x,avg(o=>o.cat[c]))).join('')}${others.length?'<p class="sm">The line on each bar is the average of the others.</p>':''}</div>
    ${Object.keys(t.lv).length?`<div class="card"><b>By difficulty</b>${[1,2,3].filter(l=>t.lv[l]?.n).map(l=>row(LV[l],t.lv[l],avg(o=>o.lv[l]))).join('')}</div>`:''}
    ${others.some(id=>t.beat[id])?`<div class="card"><b>Head to head</b><p class="sm">Questions won when both were playing.</p>${others.filter(id=>t.beat[id]).map(id=>{const[a,b]=t.beat[id];return`<div class="h2h"><div><span>${you?'You':esc(name(who))} <b>${a}</b></span><span><b>${b}</b> ${mine.has(id)?'You':esc(name(id))}</span></div><i><u style="width:${a/(a+b)*100}%"></u></i></div>`}).join('')}</div>`:''}
    <p class="sm"><b>Won</b> is questions where they got the points. <b>Answered</b> is ${[buzz?'how often they buzzed':'',voice?'how often they were heard giving the right answer':''].filter(Boolean).join(', or in spoken games ')}.${buzz?' <b>Correct</b> is how often a buzz was right.':''} <b>Speed</b> is the average time from the question opening to their answer.</p>`}
    ${all?`<p class="sm">Kept in this browser only, up to 60 games. Clearing your browser data erases it.</p>${t?`<button type="button" data-x="wipe">${sure?'Tap again to erase all past stats':'Erase past stats'}</button>`:''}`:''}`;
  };
  box.onclick=e=>{const b=e.target.closest('button');if(!b)return;const x=b.dataset.x;if(x==='close')return close();if(b.dataset.w!==undefined)who=b.dataset.w;if(x==='now'||x==='all')all=x==='all';if(x==='wipe'){if(!sure)sure=true;else{sure=false;try{localStorage.removeItem(KEY)}catch{}}}else sure=false;const y=box.scrollTop;draw();box.scrollTop=x==='now'||x==='all'?0:y};
  draw();box.showModal();
}
const close=()=>{const b=box;box=null;if(b){b.onclose=null;b.close();b.remove()}};
return{entry,add,sums,pc,past,save,open,close};
})();
if(typeof module!=='undefined')module.exports=Stats;
