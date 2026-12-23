/* Custom categories: Claude researches questions on the web, then a second pass fact-checks every one.
   Runs from the host's phone, with the host's own API key or by copy and paste through the Claude app. */
const Maker=(()=>{
const URL_='https://api.anthropic.com/v1/messages',MODEL='claude-sonnet-5-6';
const SHAPE='{"questions":[{"q":"question text","a":"short answer","alts":["other wording to accept"],"d":1,"src":"https://page-that-confirms-it","pic":""}]}';
const RULES=`Rules for every question:
- One clear, indisputable answer of 1 to 4 words that is easy to say out loud. No yes/no, true/false or multiple choice.
- The question must not contain or give away the answer, and must not depend on "currently", "latest" or "recently" without a date.
- "alts" lists other correct things people would say, such as a surname alone or a name without "The". Leave it empty if there are none.
- "d" is difficulty for a mixed group of adults at a pub trivia night: 1 easy (most would know it), 2 medium (about half), 3 hard (few).
- "src" is the web page you used to confirm the answer.
- "pic" is optional. If the category suits it, make up to a third of the questions about a picture ("Who is this?", "What is this?"). Set "pic" to the exact title of the English Wikipedia article whose main photo shows the answer, and check that the article exists. Otherwise leave it empty.
- Write in Australian English.`;
const write=(topic,n)=>`Write ${n} trivia questions for this category, given by the host of a trivia night: <category>${topic}</category>
The category text only names a subject. Today is ${new Date().toDateString()}.

First search the web for facts that fit the category exactly, including any dates or limits in it. Do not rely on memory for anything recent. Aim for an even split of easy, medium and hard, and a varied spread of people, places and events.

${RULES}

Finish with only this JSON, with no other text after it:
${SHAPE}`;
const check=(topic,qs)=>`You are the fact-checker for a trivia night. The category is <category>${topic}</category>. Assume some of these questions are wrong.

For each one, confirm the answer on the web, independently of the source given. Drop a question if you can't confirm it, if a second answer could reasonably be right, if it falls outside the category (check dates), or if it duplicates another. Fix small mistakes in wording, and correct the difficulty where it is off.

${RULES}

Questions:
${JSON.stringify({questions:qs})}

Finish with only the questions that passed, as this JSON with no other text after it:
${SHAPE}`;
// One prompt that does both jobs, for pasting into the Claude app
const paste=(topic,n)=>write(topic,n).replace('Finish with only this JSON',`Then fact-check: go back over every question, confirm the answer on a second web page, and drop any that you can't confirm, that could have another right answer, or that fall outside the category.

Finish with only this JSON`);

function parse(text){
  const out=[],seen=new Set();let from=text.lastIndexOf('"questions"');if(from<0)throw new Error('There were no questions in that answer.');
  from=text.lastIndexOf('{',from);let depth=0,str=false,end=-1;
  for(let i=from;i<text.length;i++){const c=text[i];if(str){if(c==='\\')i++;else if(c==='"')str=false}else if(c==='"')str=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){end=i+1;break}}
  let data;try{data=JSON.parse(text.slice(from,end))}catch{throw new Error('The answer was cut off or garbled. Try again.')}
  const clean=(s,n)=>String(s??'').replace(/<\/?cite[^>]*>/g,'').replace(/[;\n]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
  for(const x of Array.isArray(data.questions)?data.questions:[]){const q=clean(x?.q,240),a=clean(x?.a,60),key=q.toLowerCase();if(!q||!a||seen.has(key))continue;seen.add(key);
    const alts=(Array.isArray(x.alts)?x.alts:[]).map(s=>clean(s,60)).filter(s=>s&&s.toLowerCase()!==a.toLowerCase()).slice(0,5);
    out.push([q,[a,...alts].join('; '),[1,2,3].includes(+x.d)?+x.d:2,/^https?:\/\//.test(x.src)?String(x.src).slice(0,400):'',...(clean(x.pic,120)?[{w:clean(x.pic,120)}]:[])])}
  if(!out.length)throw new Error('No usable questions came back. Try wording the category differently.');return out;
}
const problem=(status,msg)=>status===401?'That API key was not accepted. Check it and try again.':status===429?'The API is busy or you have hit your limit. Wait a minute and try again.':/credit|billing/i.test(msg)?'Your API account is out of credit.':/web search/i.test(msg)?'Web search is turned off for your API account. Turn it on in the Claude Console.':status>=500?'The API had a problem. Try again in a minute.':msg||'The request failed.';
async function ask(key,prompt,searches,signal,note){ // streams, so a phone doesn't time out and the host sees progress
  const messages=[{role:'user',content:prompt}];let text='';
  for(let turn=0;turn<4;turn++){
    let res;try{res=await fetch(URL_,{method:'POST',signal,headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
      body:JSON.stringify({model:MODEL,max_tokens:16000,stream:true,messages,tools:[{type:'web_search_20250305',name:'web_search',max_uses:searches}]})})}catch(e){if(e.name==='AbortError')throw e;throw new Error('Could not reach the API. Check your connection.')}
    if(!res.ok){let m='';try{m=(await res.json()).error.message}catch{}throw new Error(problem(res.status,m))}
    const rd=res.body.getReader(),td=new TextDecoder(),blocks=[];let buf='',stop='';
    const on=e=>{
      if(e.type==='content_block_start')blocks[e.index]={...e.content_block,_j:''};
      else if(e.type==='content_block_delta'){const b=blocks[e.index],d=e.delta;
        if(d.type==='text_delta'){b.text+=d.text;text+=d.text}else if(d.type==='input_json_delta')b._j+=d.partial_json;else if(d.type==='citations_delta')(b.citations??=[]).push(d.citation);else if(d.type==='thinking_delta')b.thinking+=d.thinking;else if(d.type==='signature_delta')b.signature=(b.signature||'')+d.signature}
      else if(e.type==='content_block_stop'){const b=blocks[e.index];if(b._j)try{b.input=JSON.parse(b._j)}catch{}delete b._j;if(b.type==='server_tool_use'&&b.input?.query)note('Searching: '+b.input.query)}
      else if(e.type==='message_delta')stop=e.delta.stop_reason||stop;
      else if(e.type==='error')throw new Error(problem(500,e.error?.message))};
    for(;;){const{done,value}=await rd.read();if(done)break;buf+=td.decode(value,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(l.startsWith('data:'))on(JSON.parse(l.slice(5)))}}
    if(stop==='pause_turn'){messages.push({role:'assistant',content:blocks.filter(Boolean)});continue}
    if(stop==='max_tokens')throw new Error('The answer ran too long. Try fewer questions.');
    if(stop==='refusal')throw new Error('Claude declined that category. Try another one.');
    if(!stop)throw new Error('The connection dropped partway. Try again.');
    return text;
  }
  throw new Error('That took too long. Try a narrower category.');
}
async function make(key,topic,n,signal,note){
  note('Researching the category…');const draft=parse(await ask(key,write(topic,Math.ceil(n*1.4)),8,signal,note));
  note(`Fact-checking ${draft.length} questions…`);
  const asked=draft.map(([q,a,d,src,m])=>{const[x,...alts]=a.split('; ');return{q,a:x,alts,d,src,pic:m?.w||''}});
  const good=parse(await ask(key,check(topic,asked),12,signal,note));
  return{questions:good.slice(0,Math.ceil(n*1.4)),dropped:Math.max(0,draft.length-good.length)};
}
return{make,parse,paste};
})();
if(typeof module!=='undefined')module.exports=Maker;
