/* Who answers what, how often and how fast. The game keeps a short log of finished questions; everything here is worked out from it.
   One log entry: {r: round, c: category, l: difficulty 1-3, w: winner's ID or '', p: [IDs who were playing], a: [[ID, ms from the question opening, 1 right | 0 wrong | 2 not judged]],
   q: question, n: answer, t: [[ID, points after it]], d: 1 if it was worth double, b: 1 for a tie breaker} */
const Stats=(()=>{
/* ---------- the log ---------- */
function entry(s,said){ // s: the state while the answer is showing; said: [[ID, time]] of everyone heard giving the right answer
  const had=(id,l)=>l.some(x=>x[0]===id),ms=t=>Math.max(0,Math.round(t-(s.o||t)));
  const a=s.m==='v'?(s.win?said||[]:[]).map(([id,t])=>[id,ms(t),1]):(s.bz||[]).map(([id,t])=>[id,ms(t),id===s.win?1:(s.out||[]).includes(id)?0:2]);
  if(s.win&&!had(s.win,a))a.push([s.win,null,1]); // points given by hand
  return{q:s.q||'',n:s.a||'',t:s.pl.map(p=>[p[0],p[2]]),...(s.x2?{d:1}:{}),...(s.tb?{b:1}:{}),r:s.r,c:s.cat||'Other questions',l:s.lv||0,w:s.win||'',p:s.pl.filter(p=>(p[3]||had(p[0],a))&&p[0]!==s.sit&&(!s.tb||s.tb.includes(p[0]))).map(p=>p[0]),a};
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

/* ---------- the recap: points over time, and who got which question ---------- */
let last=null,lit='';const H=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),face=p=>typeof Fun!=='undefined'?Fun.av(p?.[5]):'';
const W=340,HT=210,L=30,R=52,T=10,B=24;
function series(s){ // one line per player: points after each question, starting from 0
  const log=s.log.filter(e=>e.t),n=log.length,out=s.pl.map((p,i)=>({p,i,v:[]}));
  for(const o of out){log.forEach((e,i)=>{const x=e.t.find(y=>y[0]===o.p[0]);if(x){if(!o.v.length)o.v.push([i,0]);o.v.push([i+1,x[1]])}});if(o.v.length&&s.ph==='end')o.v[o.v.length-1]=[n,o.p[2]]} // scores fixed at the end count
  return{n,out:out.filter(o=>o.v.length>1)}
}
function chart(s,me){
  const{n,out}=series(s);if(!n||!out.length)return'';last={s,me};
  const own=out.find(o=>o.p[0]===me),top=[...out].sort((a,b)=>b.p[2]-a.p[2]),col=new Set((out.length<=8?out:[...(own?[own]:[]),...top.filter(o=>o!==own)].slice(0,8)).map(o=>o.p[0]));let k=0;for(const o of out)o.k=col.has(o.p[0])?++k:0;
  if(lit&&!out.some(o=>o.p[0]===lit))lit='';
  const all=out.flatMap(o=>o.v.map(x=>x[1])),hi=Math.max(10,...all),lo=Math.min(0,...all),st=[5,10,20,50,100,200,500,1000].find(x=>(hi-lo)/x<=5)||2000,y1=Math.ceil(hi/st)*st,y0=Math.floor(lo/st)*st,X=i=>L+i/n*(W-L-R),Y=v=>T+(y1-v)/(y1-y0)*(HT-T-B);
  const ys=[];for(let v=y0;v<=y1;v+=st)ys.push(v);const xs=Math.max(1,Math.ceil(n/6)),ticks=[];for(let i=xs;i<=n;i+=xs)ticks.push(i);
  const ends=out.filter(o=>o.k).map(o=>({o,y:Y(o.v.at(-1)[1])})).sort((a,b)=>a.y-b.y||b.o.p[2]-a.o.p[2]);const gap=Math.min(19,(HT-T-6)/ends.length);ends.forEach((e,i)=>{e.l=Math.max(e.y,i?ends[i-1].l+gap:T)});const over=ends.length?ends.at(-1).l-(HT-8):0;if(over>0){ends.at(-1).l-=over;for(let i=ends.length-2;i>=0;i--)ends[i].l=Math.min(ends[i].l,ends[i+1].l-gap)}
  const line=o=>`<polyline class="k${o.k}${lit?(lit===o.p[0]?' on':' dim'):o===own?' on':''}" pathLength="1" points="${o.v.map(([i,v])=>X(i).toFixed(1)+','+Y(v).toFixed(1)).join(' ')}"/>`,order=[...out].sort((a,b)=>(a.k?1:0)-(b.k?1:0)||(a.p[0]===(lit||me)?1:0)-(b.p[0]===(lit||me)?1:0));
  return`<div class="card tl"><b>Points over time</b><svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="Points after each question. Final: ${H(top.map(o=>o.p[1]+' '+o.p[2]).join(', '))}">
  ${ys.map(v=>`<line class="g${v===0?' z':''}" x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end">${v}</text>`).join('')}${ticks.map(i=>`<text x="${X(i)}" y="${HT-6}" text-anchor="middle">${i}</text>`).join('')}
  ${order.map(line).join('')}<line class="cur" y1="${T}" y2="${HT-B}" x1="-9" x2="-9" visibility="hidden"/>
  ${ends.map(e=>`${Math.abs(e.l-e.y)>3?`<line class="lead" x1="${W-R+2}" y1="${e.y}" x2="${W-R+9}" y2="${e.l}"/>`:''}<circle class="k${e.o.k}" cx="${W-R}" cy="${e.y}" r="4"/><text class="e${lit&&lit!==e.o.p[0]?' dim':''}" x="${W-R+11}" y="${e.l+4.5}">${face(e.o.p)}<tspan dx="3">${e.o.p[2]}</tspan></text>`).join('')}</svg>
  <p class="sm say" aria-live="polite">Question number along the bottom. Touch the graph to see the scores at any point.</p>
  <div class="keys">${out.filter(o=>o.k).map(o=>`<button type="button" data-lit="${H(o.p[0])}" aria-pressed="${lit===o.p[0]}"><i class="k${o.k}"></i>${H(o.p[1])}</button>`).join('')}${out.some(o=>!o.k)?'<span class="sm"><i class="k0"></i>Everyone else</span>':''}</div></div>`;
}
function list(s){
  const nm=id=>{const p=s.pl.find(x=>x[0]===id);return p?`${face(p)} ${H(p[1])}`:'Someone who left'},sec=x=>x!=null?` in ${(x/1000).toFixed(1)} s`:'';
  return`<div class="card"><b>Every question</b><ol class="qs">${s.log.map(e=>{const w=e.a.find(x=>x[0]===e.w),bad=e.a.filter(x=>x[2]===0).map(x=>nm(x[0])),also=e.a.filter(x=>x[2]===1&&x[0]!==e.w).map(x=>nm(x[0]));return`<li>${e.b?'<p class="sm"><b>Tie breaker</b></p>':''}<p>${H(e.q||e.c)}</p>${e.n?`<p><b>${H(e.n)}</b></p>`:''}<p class="${e.w?'got':'none'}">${e.w?`${nm(e.w)} got it${sec(w?.[1])}${e.d?', double points':''}`:'Nobody got it'}</p>${also.length?`<p class="sm">Also right, but later: ${also.join(', ')}</p>`:''}${bad.length?`<p class="sm">Wrong: ${bad.join(', ')}</p>`:''}</li>`}).join('')}</ol></div>`;
}
const recap=(s,me='')=>s.log?.length?`<div class="recap">${chart(s,me)}${list(s)}</div>`:'';
if(typeof document!=='undefined'){
  document.addEventListener('click',e=>{const k=e.target.closest?.('[data-lit]');if(!k||!last)return;lit=lit===k.dataset.lit?'':k.dataset.lit;const c=k.closest('.tl');c.outerHTML=chart(last.s,last.me).replace('class="card tl"','class="card tl still"')});
  const scrub=e=>{const v=e.target.closest?.('.tl svg');if(!v||!last)return;const r=v.getBoundingClientRect(),{n,out}=series(last.s),i=Math.max(0,Math.min(n,Math.round(((e.clientX-r.left)/r.width*W-L)/(W-L-R)*n))),x=L+i/n*(W-L-R),c=v.querySelector(".cur");c.setAttribute("visibility","visible");c.setAttribute("x1",x);c.setAttribute('x2',x);
    const at=out.map(o=>[o.p,o.v.filter(q=>q[0]<=i).at(-1)?.[1]]).filter(z=>z[1]!==undefined).sort((a,b)=>b[1]-a[1]);v.parentNode.querySelector('.say').textContent=(i?'After question '+i:'At the start')+': '+at.map(([p,q])=>p[1]+' '+q).join(', ')};
  document.addEventListener('pointermove',scrub);document.addEventListener('pointerdown',scrub);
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
    ${!all&&s?recap(s,me):''}
    ${all?`<p class="sm">Kept in this browser only, up to 60 games. Clearing your browser data erases it.</p>${t?`<button type="button" data-x="wipe">${sure?'Tap again to erase all past stats':'Erase past stats'}</button>`:''}`:''}`;
  };
  box.onclick=e=>{const b=e.target.closest('button');if(!b)return;const x=b.dataset.x;if(x==='close')return close();if(b.dataset.w!==undefined)who=b.dataset.w;if(x==='now'||x==='all')all=x==='all';if(x==='wipe'){if(!sure)sure=true;else{sure=false;try{localStorage.removeItem(KEY)}catch{}}}else sure=false;const y=box.scrollTop;draw();box.scrollTop=x==='now'||x==='all'?0:y};
  draw();box.showModal();
}
const close=()=>{const b=box;box=null;if(b){b.onclose=null;b.close();b.remove()}};
return{entry,add,sums,pc,past,save,open,close,recap,chart,series};
})();
if(typeof module!=='undefined')module.exports=Stats;
